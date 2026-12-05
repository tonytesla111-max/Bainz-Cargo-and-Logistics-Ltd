import { AlertTriangle, Camera, CheckCircle2, MapPin, PackageCheck, Truck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { SignaturePad } from '../components/SignaturePad';
import { CorridorMap } from '../components/CorridorMap';
import {
  ActionBannerCard,
  AlertBanner,
  Button,
  EmptyState,
  FormField,
  getGreetingName,
  getTimeGreeting,
  KpiMetric,
  Modal,
  PortalShell,
  SectionCard,
  StatusText,
  TabBar,
} from '../components/ui';
import { WorkspaceSwitcher } from '../components/WorkspaceSwitcher';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { formatDate, LEG_STATUS_META, lookupCityCoords } from '../lib/format';

interface DriverTrip {
  legId: string;
  shipmentId: string;
  legSequence: number;
  transportMode: string;
  shipmentMode?: string;
  originCity?: string;
  destCity?: string;
  originLocation: string;
  originCountry: string;
  destLocation: string;
  destCountry: string;
  estimatedArrival?: string | null;
  legStatus: string;
  gpsSharingConsent?: number;
  latestLat?: number | null;
  latestLng?: number | null;
  latestGpsAt?: string | null;
  instructions?: string | null;
  trackingNumber: string;
  cargoDescription: string;
  deliveryAddress?: string | null;
  consigneeName?: string | null;
  consigneePhone?: string | null;
  borderPost?: string | null;
  vehicleReg?: string | null;
}

export function DriverPortalPage() {
  const { user, branding } = useAuth();

  const [trips, setTrips] = useState<DriverTrip[]>([]);
  const [activeTrip, setActiveTrip] = useState<DriverTrip | null>(null);
  const [view, setView] = useState<'trips' | 'active'>('trips');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [gpsSharing, setGpsSharing] = useState(false);
  const [driverGps, setDriverGps] = useState<{ lat: number; lng: number; recordedAt: string } | null>(null);
  const lastGpsSentAt = useRef(0);

  // Modals
  const [milestoneOpen, setMilestoneOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [podOpen, setPodOpen] = useState(false);

  // Milestone / Delay form
  const [mLocation, setMLocation] = useState('');
  const [mStatus, setMStatus] = useState<'IN_TRANSIT' | 'DELAYED' | 'CUSTOMS_PROCESSING'>('IN_TRANSIT');
  const [mNotes, setMNotes] = useState('');

  // Cargo photo form
  const [photoTitle, setPhotoTitle] = useState('Cargo Inspection / Handover Photo');
  const [photoFile, setPhotoFile] = useState<File | null>(null);

  // Digital POD form
  const [podRecipient, setPodRecipient] = useState('');
  const [podPhone, setPodPhone] = useState('+256');
  const [podId, setPodId] = useState('');
  const [podLocation, setPodLocation] = useState('');
  const [podNotes, setPodNotes] = useState('');
  const [podSig, setPodSig] = useState<string | null>(null);

  const loadTrips = useCallback(async () => {
    try {
      const res = await api.get<{ data: DriverTrip[] }>('/driver/my-trips');
      const list = res.data || [];
      setTrips(list);
      setActiveTrip((prev) => {
        if (prev) return list.find((t) => t.legId === prev.legId) || list[0] || null;
        return list[0] || null;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load assigned trips.');
    }
  }, []);

  useEffect(() => {
    void loadTrips();
  }, [loadTrips]);

  useEffect(() => {
    if (!activeTrip) {
      setDriverGps(null);
      setGpsSharing(false);
      return;
    }
    const sharingActive =
      Boolean(activeTrip.gpsSharingConsent) &&
      ['ASSIGNED', 'COLLECTED', 'IN_TRANSIT', 'DELAYED'].includes(activeTrip.legStatus);
    setGpsSharing(sharingActive);
    if (sharingActive && activeTrip.latestLat != null && activeTrip.latestLng != null) {
      setDriverGps({
        lat: Number(activeTrip.latestLat),
        lng: Number(activeTrip.latestLng),
        recordedAt: activeTrip.latestGpsAt || new Date().toISOString(),
      });
    } else {
      setDriverGps(null);
    }
  }, [activeTrip?.legId, activeTrip?.gpsSharingConsent, activeTrip?.legStatus, activeTrip?.latestLat, activeTrip?.latestLng, activeTrip?.latestGpsAt]);

  useEffect(() => {
    if (!gpsSharing || !activeTrip || !['ASSIGNED', 'COLLECTED', 'IN_TRANSIT', 'DELAYED'].includes(activeTrip.legStatus)) return;
    if (!navigator.geolocation) {
      setError('This device does not support GPS location sharing.');
      setGpsSharing(false);
      return;
    }
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const { latitude, longitude, accuracy, speed, heading } = position.coords;
        const recordedAt = new Date(position.timestamp).toISOString();
        setDriverGps({ lat: latitude, lng: longitude, recordedAt });
        if (Date.now() - lastGpsSentAt.current < 15000) return;
        lastGpsSentAt.current = Date.now();
        void api.post(`/shipments/${activeTrip.shipmentId}/gps`, {
          shipmentLegId: activeTrip.legId,
          latitude,
          longitude,
          accuracyMeters: accuracy,
          speedKmh: speed == null ? null : speed * 3.6,
          heading,
          consentVerified: true,
        }).catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to send your GPS update.'));
      },
      (geoError) => {
        setError(geoError.code === 1 ? 'Location permission was denied. Enable device location and allow this site to share GPS.' : 'Unable to read your current GPS location.');
        setGpsSharing(false);
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [gpsSharing, activeTrip?.shipmentId, activeTrip?.legId, activeTrip?.legStatus]);

  const toggleGpsSharing = async () => {
    if (!activeTrip) return;
    if (gpsSharing) {
      try {
        await api.post(`/shipments/${activeTrip.shipmentId}/gps/stop`, { shipmentLegId: activeTrip.legId });
        setGpsSharing(false);
        setSuccess('Live location sharing stopped.');
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Unable to stop location sharing.');
      }
      return;
    }
    setGpsSharing(true);
  };

  const updateLegStage = async (trip: DriverTrip, status: 'COLLECTED' | 'IN_TRANSIT') => {
    setError(null);
    try {
      await api.patch(`/shipments/${trip.shipmentId}/legs/${trip.legId}`, { status });
      setSuccess(status === 'COLLECTED' ? 'Cargo collection confirmed.' : 'Trip marked In Transit.');
      await loadTrips();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update trip status.');
    }
  };

  const handleMilestone = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    setError(null);
    try {
      await api.post(`/shipments/${activeTrip.shipmentId}/tracking`, {
        shipmentLegId: activeTrip.legId,
        status: mStatus,
        location: mLocation.trim(),
        isIncident: mStatus === 'DELAYED',
        notes: mNotes.trim() || null,
        isPublic: true,
      });
      setMilestoneOpen(false);
      setMLocation('');
      setMNotes('');
      setSuccess('Location checkpoint recorded.');
      await loadTrips();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to log checkpoint.');
    }
  };

  const handlePhotoUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeTrip || !photoFile) return;
    setError(null);
    const fd = new FormData();
    fd.append('file', photoFile);
    fd.append('docType', 'CARGO_PHOTO');
    fd.append('title', photoTitle);
    fd.append('shipmentLegId', activeTrip.legId);
    fd.append('isCustomerVisible', 'true');
    try {
      await api.upload(`/shipments/${activeTrip.shipmentId}/documents`, fd);
      setPhotoOpen(false);
      setPhotoFile(null);
      setSuccess('Cargo photo uploaded.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Photo upload failed.');
    }
  };

  const handleConfirmPod = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeTrip) return;
    setError(null);
    try {
      await api.post(`/shipments/${activeTrip.shipmentId}/deliver`, {
        shipmentLegId: activeTrip.legId,
        recipientName: podRecipient.trim(),
        recipientPhone: podPhone.trim() || null,
        recipientIdNumber: podId.trim() || null,
        deliveryLocation: podLocation.trim() || activeTrip.destLocation,
        signatureDataUrl: podSig,
        conditionNotes: podNotes.trim() || null,
      });
      setPodOpen(false);
      setPodRecipient('');
      setPodNotes('');
      setPodSig(null);
      setSuccess('Delivery confirmation saved.');
      await loadTrips();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save delivery confirmation.');
    }
  };

  const greetingName = getGreetingName(user?.name, 'Driver');
  const completedTrips = trips.filter((t) => t.legStatus === 'COMPLETED').length;
  const activeTripsCount = Math.max(0, trips.length - completedTrips);
  const driverInitials =
    greetingName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'DR';

  const dockItems = [
    { id: 'trips', label: 'Trips', icon: Truck },
    { id: 'active', label: 'Active', icon: MapPin, disabled: !activeTrip },
  ] as const;

  const portalPrimaryAction =
    activeTrip && activeTrip.legStatus !== 'COMPLETED'
      ? {
          label: 'POD Sign',
          icon: CheckCircle2,
          onClick: () => {
            setPodLocation(activeTrip.deliveryAddress || activeTrip.destLocation);
            setPodOpen(true);
          },
        }
      : undefined;

  return (
    <>
      <PortalShell
        companyName={branding.companyName}
        logoUrl={branding.logoUrl}
        portalLabel="Driver Portal"
        userName={greetingName}
        items={dockItems}
        activeId={view}
        onSelect={(id) => {
          if (id === 'active' && !activeTrip) return;
          setView(id as typeof view);
        }}
        primaryAction={portalPrimaryAction}
        headerVariant="dark"
        workspaceSwitcher={<WorkspaceSwitcher variant="light" compact />}
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-4 sm:space-y-5">
          {/* 2-Line Editorial Greeting + Circular Driver Avatar */}
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="dashboard-greeting overflow-visible py-2 font-display text-3xl sm:text-4xl font-bold text-[#0B1A2E] tracking-[-0.03em] leading-[1.5]">
                <span className="block pb-1">{getTimeGreeting()},</span>
                <span className="block break-words pb-1">{greetingName}</span>
              </h1>
              <p className="mt-1.5 text-xs font-medium text-slate-500">Assigned transport dispatch</p>
            </div>
            <Link
              to="/profile"
              title="View My Driver Account"
              aria-label="View My Driver Account"
              className="w-10 h-10 rounded-full bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E] font-display font-bold text-xs flex items-center justify-center shrink-0 mt-1 transition-colors"
            >
              {driverInitials}
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <KpiMetric
              label="Active Trips"
              value={activeTripsCount}
              subtext="Dispatched legs"
              icon={Truck}
              surface="dark"
            />
            <KpiMetric
              label="Completed Trips"
              value={completedTrips}
              subtext="POD confirmed"
              icon={CheckCircle2}
              tone="success"
              surface="soft"
            />
          </div>

          <TabBar
            activeId={view}
            onChange={(id) => {
              if (id === 'active' && !activeTrip) return;
              setView(id);
            }}
            tabs={[
              { id: 'trips', label: 'My Trips', icon: Truck, count: trips.length },
              { id: 'active', label: activeTrip ? `Active (${activeTrip.trackingNumber})` : 'Active Trip', icon: MapPin },
            ]}
          />

          <AlertBanner type="error" message={error} onClose={() => setError(null)} />
          <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

          {view === 'trips' && (
            <div className="space-y-2.5">
              {trips.length === 0 ? (
                <div className="bg-white border border-black/[0.05] rounded-[24px]">
                  <EmptyState
                    icon={Truck}
                    title="No trips assigned"
                    description="Assigned transport legs will appear here once dispatched by operations."
                  />
                </div>
              ) : (
                trips.map((t) => {
                  const st = LEG_STATUS_META[t.legStatus] || { label: t.legStatus, tone: 'neutral' as const };
                  return (
                    <button
                      key={t.legId}
                      type="button"
                      onClick={() => { setActiveTrip(t); setView('active'); }}
                      className="w-full text-left bg-white border border-black/[0.05] rounded-[24px] p-4 hover:border-[#0B1A2E] transition-colors space-y-2 cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-full bg-[#E6ECF4] text-[#0B1A2E] flex items-center justify-center shrink-0">
                            <Truck size={14} />
                          </span>
                          <span className="font-mono text-sm font-bold text-[#0B1A2E]">{t.trackingNumber}</span>
                        </div>
                        <StatusText label={st.label} tone={st.tone} />
                      </div>
                      <p className="text-sm font-semibold text-[#0B1A2E]">
                        {t.originLocation} → {t.destLocation}
                      </p>
                      <p className="text-xs text-slate-600">{t.cargoDescription}</p>
                      <div className="flex flex-wrap items-center justify-between text-[11px] font-mono text-slate-500 pt-2 border-t border-slate-100">
                        <span>Vehicle: {t.vehicleReg || '—'}</span>
                        <span>ETA: {formatDate(t.estimatedArrival)}</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {view === 'active' && activeTrip && (
            <div className="space-y-4">
              <div className="bg-[#0B1A2E] text-white rounded-[26px] p-4 sm:p-5 space-y-3.5 border border-white/10">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-sm font-bold text-[#FF6B00]">{activeTrip.trackingNumber}</p>
                    <p className="text-base font-display font-semibold text-white mt-0.5">
                      {activeTrip.originLocation} → {activeTrip.destLocation}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#FF6B00]">
                    {(LEG_STATUS_META[activeTrip.legStatus] || { label: activeTrip.legStatus }).label}
                  </span>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-xs pt-3 border-t border-white/10">
                  <div><dt className="text-slate-400">Vehicle</dt><dd className="font-mono font-semibold text-white mt-0.5">{activeTrip.vehicleReg || '—'}</dd></div>
                  <div><dt className="text-slate-400">Border Post</dt><dd className="font-semibold text-white mt-0.5">{activeTrip.borderPost || 'Direct'}</dd></div>
                  <div className="col-span-2"><dt className="text-slate-400">Cargo</dt><dd className="text-slate-200 mt-0.5">{activeTrip.cargoDescription}</dd></div>
                  {activeTrip.deliveryAddress && (
                    <div className="col-span-2"><dt className="text-slate-400">Delivery Address</dt><dd className="font-medium text-white mt-0.5">{activeTrip.deliveryAddress}</dd></div>
                  )}
                  {activeTrip.consigneeName && (
                    <div className="col-span-2">
                      <dt className="text-slate-400">Consignee Contact</dt>
                      <dd className="font-mono text-white mt-0.5">{activeTrip.consigneeName} {activeTrip.consigneePhone ? `· ${activeTrip.consigneePhone}` : ''}</dd>
                    </div>
                  )}
                  {activeTrip.instructions && (
                    <div className="col-span-2 bg-white/8 border border-white/10 rounded-xl p-2.5">
                      <dt className="font-semibold text-[#FF6B00]">Trip Instructions</dt>
                      <dd className="text-slate-200 mt-0.5">{activeTrip.instructions}</dd>
                    </div>
                  )}
                </dl>
              </div>

              <SectionCard title="Live Cargo Tracking" subtitle="Share your device GPS while this assigned transport leg is active">
                <CorridorMap
                  points={[{
                    id: activeTrip.shipmentId,
                    trackingNumber: activeTrip.trackingNumber,
                    originCity: lookupCityCoords(activeTrip.originLocation) ? activeTrip.originLocation : (activeTrip.originCity || activeTrip.originLocation),
                    destCity: lookupCityCoords(activeTrip.destLocation) ? activeTrip.destLocation : (activeTrip.destCity || activeTrip.destLocation),
                    shipmentMode: activeTrip.transportMode || activeTrip.shipmentMode,
                    status: activeTrip.legStatus,
                    vehicleReg: activeTrip.vehicleReg,
                    lat: driverGps?.lat ?? null,
                    lng: driverGps?.lng ?? null,
                    locationSource: driverGps ? 'GPS' : 'ROUTE',
                    locationUpdatedAt: driverGps?.recordedAt || null,
                    lastLocation: driverGps ? 'This device (Live GPS)' : null,
                  }]}
                  focusOrigin={lookupCityCoords(activeTrip.originLocation) ? activeTrip.originLocation : (activeTrip.originCity || activeTrip.originLocation)}
                  focusDest={lookupCityCoords(activeTrip.destLocation) ? activeTrip.destLocation : (activeTrip.destCity || activeTrip.destLocation)}
                  showRoadRoute={activeTrip.transportMode === 'ROAD' || activeTrip.shipmentMode === 'ROAD' || activeTrip.shipmentMode === 'MULTIMODAL'}
                  height={300}
                  mobileHeight={240}
                  gestureHandling="greedy"
                />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">{gpsSharing ? 'GPS sharing is on. Your latest position is sent about every 15 seconds.' : 'GPS sharing is off. No live vehicle position is being sent.'}</p>
                  <Button size="sm" variant={gpsSharing ? 'secondary' : 'primary'} onClick={toggleGpsSharing}>
                    {gpsSharing ? 'Stop Location Sharing' : 'Share Live Location'}
                  </Button>
                </div>
              </SectionCard>

              {activeTrip.legStatus !== 'COMPLETED' ? (
                <div className="space-y-3">
                  <ActionBannerCard
                    title="Confirm Delivery & Signature"
                    subtitle="Capture recipient Proof of Delivery (POD) and complete leg"
                    icon={CheckCircle2}
                    onClick={() => {
                      setPodLocation(activeTrip.deliveryAddress || activeTrip.destLocation);
                      setPodOpen(true);
                    }}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeTrip.legStatus === 'ASSIGNED' && (
                      <button
                        type="button"
                        onClick={() => updateLegStage(activeTrip, 'COLLECTED')}
                        className="min-h-[42px] px-4 rounded-full bg-[#0B1A2E] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <PackageCheck size={16} /> Confirm Cargo Collected
                      </button>
                    )}
                    {activeTrip.legStatus === 'COLLECTED' && (
                      <button
                        type="button"
                        onClick={() => updateLegStage(activeTrip, 'IN_TRANSIT')}
                        className="min-h-[42px] px-4 rounded-full bg-[#0B1A2E] text-white text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Truck size={16} /> Start Transit Journey
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setMilestoneOpen(true)}
                      className="min-h-[42px] px-4 rounded-full bg-white border border-black/10 text-[#0B1A2E] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <MapPin size={16} /> Log Checkpoint / Delay
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhotoOpen(true)}
                      className="min-h-[42px] px-4 rounded-full bg-white border border-black/10 text-[#0B1A2E] text-xs sm:text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Camera size={16} /> Upload Cargo Photo
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-[22px] bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm font-medium flex items-center gap-2">
                  <CheckCircle2 size={17} /> This transport leg is completed and POD has been saved.
                </div>
              )}
            </div>
          )}
        </div>
      </PortalShell>

      <Modal open={milestoneOpen} onClose={() => setMilestoneOpen(false)} title="Log Checkpoint or Delay">
        <form onSubmit={handleMilestone} className="space-y-4">
          <FormField label="Status Update">
            <select className="bcl-input min-h-[44px]" value={mStatus} onChange={(e) => setMStatus(e.target.value as typeof mStatus)}>
              <option value="IN_TRANSIT">In Transit Checkpoint</option>
              <option value="CUSTOMS_PROCESSING">Arrived at Customs</option>
              <option value="DELAYED">Report Delay</option>
            </select>
          </FormField>
          <FormField label="Location" required>
            <input className="bcl-input min-h-[44px]" value={mLocation} onChange={(e) => setMLocation(e.target.value)} placeholder="e.g. Eldoret / Malaba Border" required />
          </FormField>
          <FormField label="Notes">
            <textarea className="bcl-input min-h-[80px]" value={mNotes} onChange={(e) => setMNotes(e.target.value)} placeholder="Checkpoint notes or delay reason..." />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setMilestoneOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent">{mStatus === 'DELAYED' ? <AlertTriangle size={14} /> : <MapPin size={14} />} Submit Update</Button>
          </div>
        </form>
      </Modal>

      <Modal open={photoOpen} onClose={() => setPhotoOpen(false)} title="Upload Cargo Photo">
        <form onSubmit={handlePhotoUpload} className="space-y-4">
          <FormField label="Caption" required><input className="bcl-input min-h-[44px]" value={photoTitle} onChange={(e) => setPhotoTitle(e.target.value)} required /></FormField>
          <FormField label="Photo File" required><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} required className="text-xs" /></FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPhotoOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent">Upload Photo</Button>
          </div>
        </form>
      </Modal>

      <Modal open={podOpen} onClose={() => setPodOpen(false)} title="Confirm Cargo Delivery (POD)">
        <form onSubmit={handleConfirmPod} className="space-y-4">
          <FormField label="Recipient Name" required><input className="bcl-input min-h-[44px]" value={podRecipient} onChange={(e) => setPodRecipient(e.target.value)} required /></FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField label="Recipient Phone"><input className="bcl-input min-h-[44px] font-mono" value={podPhone} onChange={(e) => setPodPhone(e.target.value)} /></FormField>
            <FormField label="Recipient ID No."><input className="bcl-input min-h-[44px] font-mono" value={podId} onChange={(e) => setPodId(e.target.value)} /></FormField>
          </div>
          <FormField label="Delivery Location" required><input className="bcl-input min-h-[44px]" value={podLocation} onChange={(e) => setPodLocation(e.target.value)} required /></FormField>
          <FormField label="Condition Notes"><textarea className="bcl-input min-h-[70px]" value={podNotes} onChange={(e) => setPodNotes(e.target.value)} placeholder="Cargo received intact..." /></FormField>
          <div>
            <p className="text-xs font-medium text-slate-700 mb-1.5">Recipient Signature</p>
            <SignaturePad onChange={setPodSig} height={150} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPodOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent"><CheckCircle2 size={14} /> Complete Delivery</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
