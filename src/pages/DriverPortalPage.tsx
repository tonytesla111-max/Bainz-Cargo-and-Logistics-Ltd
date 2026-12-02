import { AlertTriangle, Camera, CheckCircle2, MapPin, Navigation, PackageCheck, Truck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { PiloTabHero } from '../components/PiloTabHero';
import { SignaturePad } from '../components/SignaturePad';
import { AlertBanner, Button, EmptyState, FormField, getTimeGreeting, Modal, PortalShell, StatusText } from '../components/ui';
import { WorkspaceSwitcher } from '../components/WorkspaceSwitcher';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { formatDate, LEG_STATUS_META } from '../lib/format';

interface DriverTrip {
  legId: string;
  shipmentId: string;
  legSequence: number;
  transportMode: string;
  originLocation: string;
  originCountry: string;
  destLocation: string;
  destCountry: string;
  plannedDeparture?: string | null;
  estimatedArrival?: string | null;
  legStatus: string;
  gpsSharingConsent: number;
  instructions?: string | null;
  requiredDocuments?: string | null;
  trackingNumber: string;
  cargoDescription: string;
  weightKg?: number | null;
  weightUnit?: string | null;
  deliveryAddress?: string | null;
  consigneeName?: string | null;
  consigneePhone?: string | null;
  borderPost?: string | null;
  vehicleReg?: string | null;
  transporterName?: string | null;
  hasDeliveryConfirmation: number;
}

export function DriverPortalPage() {
  const { user, branding } = useAuth();

  const [trips, setTrips] = useState<DriverTrip[]>([]);
  const [activeTrip, setActiveTrip] = useState<DriverTrip | null>(null);
  const [view, setView] = useState<'trips' | 'active'>('trips');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Consent-based real browser Geolocation sharing state (NEVER simulated)
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [gpsStatus, setGpsStatus] = useState<string>('Location sharing is OFF. Enable only during active transit.');
  const [lastCoords, setLastCoords] = useState<{ lat: number; lng: number } | null>(null);
  const watchIdRef = useRef<number | null>(null);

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
  const [podNotes, setPodNotes] = useState('');
  const [podSig, setPodSig] = useState<string | null>(null);

  const loadTrips = useCallback(async () => {
    try {
      const res = await api.get<{ data: DriverTrip[] }>('/driver/my-trips');
      const list = res.data || [];
      setTrips(list);
      if (activeTrip) {
        const refreshed = list.find((t) => t.legId === activeTrip.legId) || null;
        setActiveTrip(refreshed);
      } else if (list.length > 0) {
        setActiveTrip(list[0]);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load assigned trips.');
    }
  }, [activeTrip]);

  useEffect(() => {
    void loadTrips();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && 'geolocation' in navigator) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setGpsEnabled(false);
  }, []);

  useEffect(() => () => stopGpsWatch(), [stopGpsWatch]);

  const toggleRealGps = () => {
    if (!activeTrip) return;
    if (gpsEnabled) {
      stopGpsWatch();
      setGpsStatus('Location sharing paused by driver.');
      return;
    }
    if (!['ASSIGNED', 'COLLECTED', 'IN_TRANSIT', 'DELAYED'].includes(activeTrip.legStatus)) {
      setError('Location sharing is only permitted while your assigned transport leg is active.');
      return;
    }
    if (!('geolocation' in navigator)) {
      setError('Browser geolocation is unavailable on this device. Please log manual location milestones instead.');
      return;
    }

    setError(null);
    setGpsEnabled(true);
    setGpsStatus('Requesting real GPS fix from device...');

    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const { latitude, longitude, accuracy, speed, heading } = pos.coords;
        setLastCoords({ lat: latitude, lng: longitude });
        setGpsStatus(`Sharing live GPS (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`);
        try {
          await api.post(`/shipments/${activeTrip.shipmentId}/gps`, {
            shipmentLegId: activeTrip.legId,
            latitude,
            longitude,
            accuracyMeters: accuracy,
            speedKmh: speed != null ? Number((speed * 3.6).toFixed(1)) : null,
            heading: heading ?? null,
            consentVerified: true,
          });
        } catch {
          // keep watching; user will see status if session drops
        }
      },
      (geoErr) => {
        stopGpsWatch();
        setGpsStatus(`GPS unavailable (${geoErr.message}). Use Manual Milestone Update below.`);
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 }
    );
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
        location: mLocation,
        latitude: lastCoords?.lat ?? null,
        longitude: lastCoords?.lng ?? null,
        isIncident: mStatus === 'DELAYED',
        notes: mNotes || null,
        isPublic: true,
      });
      setMilestoneOpen(false);
      setMLocation('');
      setMNotes('');
      setSuccess('Location milestone recorded.');
      await loadTrips();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to log milestone.');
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
      setSuccess('Cargo photo uploaded to shipment dossier.');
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
        recipientName: podRecipient,
        recipientPhone: podPhone || null,
        recipientIdNumber: podId || null,
        signatureDataUrl: podSig,
        conditionNotes: podNotes || null,
        latitude: lastCoords?.lat ?? null,
        longitude: lastCoords?.lng ?? null,
      });
      stopGpsWatch();
      setPodOpen(false);
      setPodRecipient('');
      setPodNotes('');
      setPodSig(null);
      setSuccess('Delivery confirmed and digital signature saved.');
      await loadTrips();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save delivery confirmation.');
    }
  };

  const completedTrips = trips.filter((t) => t.legStatus === 'COMPLETED').length;
  const completedPct = trips.length > 0 ? Math.round((completedTrips / trips.length) * 100) : 0;

  const primaryDriverAction = activeTrip
    ? activeTrip.legStatus === 'ASSIGNED'
      ? {
          title: 'Confirm Cargo Collected',
          subtitle: `${activeTrip.trackingNumber} · ${activeTrip.originLocation}`,
          onClick: () => void updateLegStage(activeTrip, 'COLLECTED'),
        }
      : activeTrip.legStatus === 'COLLECTED'
        ? {
            title: 'Start Transit Journey',
            subtitle: `${activeTrip.originLocation} → ${activeTrip.destLocation}`,
            onClick: () => void updateLegStage(activeTrip, 'IN_TRANSIT'),
          }
        : activeTrip.legStatus !== 'COMPLETED'
          ? {
              title: 'Confirm Delivery & POD',
              subtitle: `Capture recipient signature for ${activeTrip.trackingNumber}`,
              onClick: () => setPodOpen(true),
            }
          : {
              title: 'Browse Trip Queue',
              subtitle: `${trips.length} assigned transport leg(s)`,
              onClick: () => setView('trips'),
            }
    : {
        title: 'My Trip Queue',
        subtitle: 'Assigned legs from your transporter appear here',
        onClick: () => setView('trips'),
      };

  const dockItems = [
    { id: 'trips', label: 'Trips', icon: Truck },
    { id: 'active', label: 'Active', icon: MapPin, disabled: !activeTrip },
  ] as const;

  const portalPrimaryAction =
    activeTrip && activeTrip.legStatus !== 'COMPLETED'
      ? { label: 'POD Sign', icon: CheckCircle2, onClick: () => setPodOpen(true) }
      : undefined;

  return (
    <>
      <PortalShell
        companyName={branding.companyName}
        logoUrl={branding.logoUrl}
        portalLabel="Driver Portal"
        userName={user?.name}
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
        <PiloTabHero
          title={`${getTimeGreeting()}, ${user?.name?.split(' ')[0] || 'Driver'}`}
          subtitle="Today's trip legs & POD"
          focusOrigin={view === 'active' ? activeTrip?.originLocation : undefined}
          focusDest={view === 'active' ? activeTrip?.destLocation : undefined}
          mapTrail={lastCoords ? [{ lat: lastCoords.lat, lng: lastCoords.lng, label: 'Current GPS' }] : undefined}
          focusCta={
            activeTrip && activeTrip.legStatus !== 'COMPLETED'
              ? {
                  label: gpsEnabled ? 'Pause GPS' : 'Share GPS',
                  onClick: toggleRealGps,
                }
              : undefined
          }
          primaryAction={primaryDriverAction}
          leftMetric={{
            value: trips.length,
            label: 'Assigned Legs',
            subtext: `${trips.length - completedTrips} active`,
          }}
          rightMetric={{
            value: `${completedPct}%`,
            label: 'Completed Legs',
            subtext: `${completedTrips} of ${trips.length} PODs saved`,
            progressPct: completedPct,
          }}
          tabs={[
            { id: 'trips', label: 'My Trips', icon: Truck, badge: trips.length },
            { id: 'active', label: 'Active Leg', icon: MapPin, badge: activeTrip ? activeTrip.trackingNumber : undefined },
          ]}
          activeTab={view}
          onTabChange={(id) => {
            if (id === 'active' && !activeTrip) return;
            setView(id as typeof view);
          }}
        />

        <AlertBanner type="error" message={error} onClose={() => setError(null)} />
        <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

        {view === 'trips' && (
          <div className="space-y-3">
            {trips.length === 0 ? (
              <div className="bg-white border border-black/[0.06] rounded-3xl">
                <EmptyState
                  title="No trips assigned"
                  description="When your transporter assigns you a shipment leg, your collection and delivery instructions will appear here."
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
                    className="w-full text-left bg-white border border-black/[0.06] rounded-3xl p-5 hover:border-[#0B1A2E] transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-[#0B1A2E]">{t.trackingNumber}</span>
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
            <div className="bg-[#0B1A2E] text-white rounded-3xl p-6 space-y-4 border border-white/10">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono text-base font-bold text-[#FF6B00]">{activeTrip.trackingNumber}</p>
                  <p className="text-base font-display font-semibold text-white mt-0.5">
                    Leg {activeTrip.legSequence}: {activeTrip.originLocation} → {activeTrip.destLocation}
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
                  <div className="col-span-2 bg-white/8 border border-white/10 rounded-2xl p-3">
                    <dt className="font-semibold text-[#FF6B00]">Trip Instructions</dt>
                    <dd className="text-slate-200 mt-0.5">{activeTrip.instructions}</dd>
                  </div>
                )}
              </dl>
            </div>

            {/* Consent-Based Real GPS Sharing Card */}
            {activeTrip.legStatus !== 'COMPLETED' && (
              <div className="bg-white border border-black/[0.06] rounded-3xl p-5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-[#0B1A2E] flex items-center gap-1.5">
                      <Navigation size={15} className="text-[#0B1A2E]" /> Live Trip GPS Sharing
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">{gpsStatus}</p>
                  </div>
                  <button
                    type="button"
                    onClick={toggleRealGps}
                    className={`min-h-[44px] px-5 rounded-full text-xs font-semibold shrink-0 transition-colors ${
                      gpsEnabled ? 'bg-[#FF6B00] text-[#0B1A2E]' : 'bg-[#E6ECF4] text-[#0B1A2E] hover:bg-[#DCE4F0]'
                    }`}
                  >
                    {gpsEnabled ? 'Sharing ON' : 'Enable GPS'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Real device coordinates are shared strictly with your consent during this active leg and stop automatically upon delivery.
                </p>
              </div>
            )}

            {/* Large Touch Action Buttons (>= 48px touch targets) */}
            {activeTrip.legStatus !== 'COMPLETED' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeTrip.legStatus === 'ASSIGNED' && (
                  <button
                    type="button"
                    onClick={() => updateLegStage(activeTrip, 'COLLECTED')}
                    className="min-h-[48px] px-5 rounded-full bg-[#0B1A2E] text-white text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    <PackageCheck size={17} /> Confirm Cargo Collected
                  </button>
                )}
                {activeTrip.legStatus === 'COLLECTED' && (
                  <button
                    type="button"
                    onClick={() => updateLegStage(activeTrip, 'IN_TRANSIT')}
                    className="min-h-[48px] px-5 rounded-full bg-[#0B1A2E] text-white text-sm font-semibold flex items-center justify-center gap-2"
                  >
                    <Truck size={17} /> Start Transit Journey
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setMilestoneOpen(true)}
                  className="min-h-[48px] px-5 rounded-full bg-white border border-black/10 text-[#0B1A2E] text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <MapPin size={17} /> Log Checkpoint / Delay
                </button>
                <button
                  type="button"
                  onClick={() => setPhotoOpen(true)}
                  className="min-h-[48px] px-5 rounded-full bg-white border border-black/10 text-[#0B1A2E] text-sm font-semibold flex items-center justify-center gap-2"
                >
                  <Camera size={17} /> Upload Cargo Photo
                </button>
                <button
                  type="button"
                  onClick={() => setPodOpen(true)}
                  className="min-h-[52px] px-5 rounded-full bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E] text-sm font-bold flex items-center justify-center gap-2 sm:col-span-2"
                >
                  <CheckCircle2 size={17} /> Confirm Delivery &amp; Capture Signature
                </button>
              </div>
            ) : (
              <div className="p-5 rounded-3xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-medium flex items-center gap-2">
                <CheckCircle2 size={18} /> This transport leg is completed and POD has been submitted.
              </div>
            )}
          </div>
        )}
      </PortalShell>

      {/* Manual Milestone / Delay Modal */}
      <Modal open={milestoneOpen} onClose={() => setMilestoneOpen(false)} title="Log Checkpoint or Delay">
        <form onSubmit={handleMilestone} className="space-y-4">
          <FormField label="Update Type">
            <select className="bcl-input min-h-[44px]" value={mStatus} onChange={(e) => setMStatus(e.target.value as 'IN_TRANSIT' | 'DELAYED' | 'CUSTOMS_PROCESSING')}>
              <option value="IN_TRANSIT">In Transit Checkpoint</option>
              <option value="CUSTOMS_PROCESSING">Arrived at Border / Customs</option>
              <option value="DELAYED">Report Delay / Road Incident</option>
            </select>
          </FormField>
          <FormField label="Current Location" required>
            <input className="bcl-input min-h-[44px]" value={mLocation} onChange={(e) => setMLocation(e.target.value)} placeholder="e.g. Eldoret Weighbridge / Malaba Border" required />
          </FormField>
          <FormField label="Notes">
            <textarea className="bcl-input min-h-[80px]" value={mNotes} onChange={(e) => setMNotes(e.target.value)} placeholder="Queue time, seal status, or delay reason..." />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setMilestoneOpen(false)}>Cancel</Button>
            <Button type="submit">{mStatus === 'DELAYED' ? <AlertTriangle size={14} /> : <MapPin size={14} />} Submit Update</Button>
          </div>
        </form>
      </Modal>

      {/* Cargo Photo Modal */}
      <Modal open={photoOpen} onClose={() => setPhotoOpen(false)} title="Upload Cargo / Delivery Photo">
        <form onSubmit={handlePhotoUpload} className="space-y-4">
          <FormField label="Photo Caption" required>
            <input className="bcl-input min-h-[44px]" value={photoTitle} onChange={(e) => setPhotoTitle(e.target.value)} required />
          </FormField>
          <FormField label="Take or Choose Photo" required>
            <input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} required className="text-xs" />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPhotoOpen(false)}>Cancel</Button>
            <Button type="submit">Upload Photo</Button>
          </div>
        </form>
      </Modal>

      {/* Digital POD Modal */}
      <Modal open={podOpen} onClose={() => setPodOpen(false)} title="Confirm Cargo Delivery (Digital POD)">
        <form onSubmit={handleConfirmPod} className="space-y-4">
          <FormField label="Recipient Full Name" required>
            <input className="bcl-input min-h-[44px]" value={podRecipient} onChange={(e) => setPodRecipient(e.target.value)} required />
          </FormField>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
            <FormField label="Recipient Phone"><input className="bcl-input min-h-[44px] font-mono" value={podPhone} onChange={(e) => setPodPhone(e.target.value)} /></FormField>
            <FormField label="Recipient ID No."><input className="bcl-input min-h-[44px] font-mono" value={podId} onChange={(e) => setPodId(e.target.value)} /></FormField>
          </div>
          <FormField label="Delivery Condition Notes">
            <textarea className="bcl-input min-h-[70px]" value={podNotes} onChange={(e) => setPodNotes(e.target.value)} placeholder="Cargo received intact..." />
          </FormField>
          <div>
            <p className="text-xs font-medium text-slate-700 mb-1.5">Recipient Signature</p>
            <SignaturePad onChange={setPodSig} height={150} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setPodOpen(false)}>Cancel</Button>
            <Button type="submit"><CheckCircle2 size={14} /> Complete Delivery</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
