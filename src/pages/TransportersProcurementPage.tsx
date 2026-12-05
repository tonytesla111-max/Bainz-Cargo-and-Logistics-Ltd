import { Building2, Download, Edit3, FileText, Plus, ShieldCheck, Truck, Upload, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CorridorMap, type MapShipmentPoint } from '../components/CorridorMap';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertBanner,
  Button,
  EmptyState,
  FormField,
  Modal,
  PageHeader,
  SearchBar,
  SectionCard,
  StatusText,
  TabBar,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, openAuthenticatedFile } from '../lib/api';
import { formatDate, TRANSPORTER_DOC_LABELS, VEHICLE_TYPES, VERIFICATION_STATUS_META } from '../lib/format';
import { useRegisterTabCreateAction } from '../lib/tabAction';

interface Transporter {
  id: string;
  businessName: string;
  contactPerson?: string | null;
  phone?: string | null;
  email?: string | null;
  country: string;
  operatingRegions?: string | null;
  availableRoutes?: string | null;
  bankName?: string | null;
  bankAccountNo?: string | null;
  mobileMoneyNumber?: string | null;
  verificationStatus: string;
  verificationNotes?: string | null;
  isActive: number;
  vehicleCount: number;
  driverCount: number;
  documentCount: number;
  totalAssignments?: number;
}

interface TransporterDoc {
  id: string;
  docType: string;
  title: string;
  documentNumber?: string | null;
  expiryDate?: string | null;
  originalName: string;
}

interface DriverRow {
  id: string;
  transporterId: string;
  transporterName: string;
  vehicleId?: string | null;
  vehicleReg?: string | null;
  vehicleType?: string | null;
  name: string;
  phone: string;
  licenseNo: string;
  licenseExpiry?: string | null;
  status: 'AVAILABLE' | 'ON_TRIP' | 'OFF_DUTY' | 'INACTIVE';
  isActive: number;
  currentTrackingNumber?: string | null;
}

interface VehicleRow {
  id: string;
  transporterId: string;
  transporterName: string;
  registrationNo: string;
  type: string;
  make?: string | null;
  capacityTonnes?: number | null;
  insuranceExpiry?: string | null;
  fitnessExpiry?: string | null;
  status: 'AVAILABLE' | 'IN_TRANSIT' | 'MAINTENANCE' | 'OUT_OF_SERVICE';
}

const DRIVER_STATUS_META: Record<string, { label: string; tone: 'success' | 'info' | 'warning' | 'neutral' }> = {
  AVAILABLE: { label: 'Available', tone: 'success' },
  ON_TRIP: { label: 'On Trip', tone: 'info' },
  OFF_DUTY: { label: 'Off Duty', tone: 'warning' },
  INACTIVE: { label: 'Inactive', tone: 'neutral' },
};

const VEHICLE_STATUS_META: Record<string, { label: string; tone: 'success' | 'info' | 'warning' | 'danger' }> = {
  AVAILABLE: { label: 'Available', tone: 'success' },
  IN_TRANSIT: { label: 'In Transit', tone: 'info' },
  MAINTENANCE: { label: 'Maintenance', tone: 'warning' },
  OUT_OF_SERVICE: { label: 'Out of Service', tone: 'danger' },
};

export function TransportersProcurementPage() {
  const { hasRole } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const isManagement = hasRole('SUPER_ADMIN', 'MANAGEMENT');
  const canOperate = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS');
  const canManageFleet = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN');
  const isTransporterPartner = hasRole('TRANSPORTER_ADMIN');

  const [tab, setTab] = useState<'transporters' | 'drivers' | 'vehicles'>('transporters');
  const [search, setSearch] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);

  const [transporters, setTransporters] = useState<Transporter[]>([]);
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [cargoMapPoints, setCargoMapPoints] = useState<MapShipmentPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Transporter Add/Edit modal
  const [trnModalOpen, setTrnModalOpen] = useState(false);
  const [editingTrn, setEditingTrn] = useState<Transporter | null>(null);
  const [tName, setTName] = useState('');
  const [tContact, setTContact] = useState('');
  const [tPhone, setTPhone] = useState('+256');
  const [tEmail, setTEmail] = useState('');
  const [tCountry, setTCountry] = useState('Uganda');
  const [tRegions, setTRegions] = useState('Kampala, Malaba, Mombasa');
  const [tRoutes, setTRoutes] = useState('');
  const [tBank, setTBank] = useState('');
  const [tAcc, setTAcc] = useState('');
  const [tMomo, setTMomo] = useState('');
  const [tActive, setTActive] = useState(true);

  // Compliance Docs & Verification modals
  const [docsTrn, setDocsTrn] = useState<Transporter | null>(null);
  const [trnDocs, setTrnDocs] = useState<TransporterDoc[]>([]);
  const [tdType, setTdType] = useState('GOODS_IN_TRANSIT_INSURANCE');
  const [tdTitle, setTdTitle] = useState('');
  const [tdRef, setTdRef] = useState('');
  const [tdExpiry, setTdExpiry] = useState('');
  const [tdFile, setTdFile] = useState<File | null>(null);

  const [verifyTrn, setVerifyTrn] = useState<Transporter | null>(null);
  const [vStatus, setVStatus] = useState<'VERIFIED' | 'SUSPENDED' | 'REJECTED'>('VERIFIED');
  const [vNotes, setVNotes] = useState('');

  // Driver Add/Edit modal
  const [drvModalOpen, setDrvModalOpen] = useState(false);
  const [editingDrv, setEditingDrv] = useState<DriverRow | null>(null);
  const [dTrnId, setDTrnId] = useState('');
  const [dVehId, setDVehId] = useState('');
  const [dName, setDName] = useState('');
  const [dPhone, setDPhone] = useState('+256');
  const [dLic, setDLic] = useState('');
  const [dLicExp, setDLicExp] = useState('');
  const [dStatus, setDStatus] = useState<DriverRow['status']>('AVAILABLE');

  // Vehicle Add/Edit modal
  const [vehModalOpen, setVehModalOpen] = useState(false);
  const [editingVeh, setEditingVeh] = useState<VehicleRow | null>(null);
  const [vTrnId, setVTrnId] = useState('');
  const [vReg, setVReg] = useState('');
  const [vType, setVType] = useState('TRAILER');
  const [vMake, setVMake] = useState('');
  const [vCap, setVCap] = useState('30');
  const [vInsExp, setVInsExp] = useState('');
  const [vFitExp, setVFitExp] = useState('');
  const [vehStatus, setVehStatus] = useState<VehicleRow['status']>('AVAILABLE');

  const [savingTrn, setSavingTrn] = useState(false);
  const [uploadingTrnDoc, setUploadingTrnDoc] = useState(false);
  const [savingVerify, setSavingVerify] = useState(false);
  const [savingDrv, setSavingDrv] = useState(false);
  const [savingVeh, setSavingVeh] = useState(false);

  const refreshCargoMap = useCallback(async () => {
    try {
      const res = await api.get<{ data: MapShipmentPoint[] }>('/shipments/role-map');
      setCargoMapPoints(res.data || []);
    } catch {
      // The fleet workspace remains usable if the tracking feed is temporarily unavailable.
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const inactiveQs = includeInactive ? '?includeInactive=1' : '';
      const [tRes, dRes, vRes] = await Promise.all([
        api.get<{ data: Transporter[] }>(`/transporters${inactiveQs}`),
        api.get<{ data: DriverRow[] }>(`/drivers${inactiveQs}`),
        api.get<{ data: VehicleRow[] }>('/vehicles'),
      ]);
      setTransporters(tRes.data || []);
      setDrivers(dRes.data || []);
      setVehicles(vRes.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load transporters and fleet.');
    } finally {
      setLoading(false);
    }
  }, [includeInactive]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!isTransporterPartner) return;
    void refreshCargoMap();
    const refresh = window.setInterval(() => void refreshCargoMap(), 15000);
    return () => window.clearInterval(refresh);
  }, [isTransporterPartner, refreshCargoMap]);

  const openNewTransporter = useCallback(() => {
    setEditingTrn(null);
    setTName('');
    setTContact('');
    setTPhone('+256');
    setTEmail('');
    setTCountry('Uganda');
    setTRegions('Kampala, Malaba, Mombasa');
    setTRoutes('');
    setTBank('');
    setTAcc('');
    setTMomo('');
    setTActive(true);
    setTrnModalOpen(true);
  }, []);

  const openEditTransporter = (t: Transporter) => {
    setEditingTrn(t);
    setTName(t.businessName);
    setTContact(t.contactPerson || '');
    setTPhone(t.phone || '');
    setTEmail(t.email || '');
    setTCountry(t.country || 'Uganda');
    setTRegions(t.operatingRegions || '');
    setTRoutes(t.availableRoutes || '');
    setTBank(t.bankName || '');
    setTAcc(t.bankAccountNo || '');
    setTMomo(t.mobileMoneyNumber || '');
    setTActive(Boolean(t.isActive));
    setTrnModalOpen(true);
  };

  const openNewDriver = useCallback(() => {
    setEditingDrv(null);
    setDTrnId(transporters[0]?.id || '');
    setDVehId('');
    setDName('');
    setDPhone('+256');
    setDLic('');
    setDLicExp('');
    setDStatus('AVAILABLE');
    setDrvModalOpen(true);
  }, [transporters]);

  const openEditDriver = (d: DriverRow) => {
    setEditingDrv(d);
    setDTrnId(d.transporterId);
    setDVehId(d.vehicleId || '');
    setDName(d.name);
    setDPhone(d.phone);
    setDLic(d.licenseNo);
    setDLicExp(d.licenseExpiry ? d.licenseExpiry.slice(0, 10) : '');
    setDStatus(d.status);
    setDrvModalOpen(true);
  };

  const openNewVehicle = useCallback(() => {
    setEditingVeh(null);
    setVTrnId(transporters[0]?.id || '');
    setVReg('');
    setVType('TRAILER');
    setVMake('');
    setVCap('30');
    setVInsExp('');
    setVFitExp('');
    setVehStatus('AVAILABLE');
    setVehModalOpen(true);
  }, [transporters]);

  const openEditVehicle = (v: VehicleRow) => {
    setEditingVeh(v);
    setVTrnId(v.transporterId);
    setVReg(v.registrationNo);
    setVType(v.type);
    setVMake(v.make || '');
    setVCap(String(v.capacityTonnes ?? 30));
    setVInsExp(v.insuranceExpiry ? v.insuranceExpiry.slice(0, 10) : '');
    setVFitExp(v.fitnessExpiry ? v.fitnessExpiry.slice(0, 10) : '');
    setVehStatus(v.status);
    setVehModalOpen(true);
  };

  useEffect(() => {
    const newAction = searchParams.get('new');
    if (!canOperate || !newAction) return;
    if (newAction === 'transporter') {
      setTab('transporters');
      openNewTransporter();
    } else if (newAction === 'driver') {
      setTab('drivers');
      openNewDriver();
    } else if (newAction === 'vehicle') {
      setTab('vehicles');
      openNewVehicle();
    }
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    setSearchParams(next, { replace: true });
  }, [canOperate, openNewDriver, openNewTransporter, openNewVehicle, searchParams, setSearchParams]);

  useRegisterTabCreateAction(
    canOperate
      ? tab === 'drivers'
        ? { label: 'Add Driver', onTrigger: openNewDriver }
        : tab === 'vehicles'
          ? { label: 'Add Vehicle', onTrigger: openNewVehicle }
          : { label: 'Add Transporter', onTrigger: openNewTransporter }
      : null,
    [canOperate, tab, openNewDriver, openNewTransporter, openNewVehicle]
  );

  const handleSaveTransporter = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingTrn(true);
    try {
      const payload = {
        businessName: tName.trim(),
        contactPerson: tContact.trim() || null,
        phone: tPhone.trim() || null,
        email: tEmail.trim() || null,
        country: tCountry.trim() || 'Uganda',
        operatingRegions: tRegions.trim() || null,
        availableRoutes: tRoutes.trim() || null,
        bankName: tBank.trim() || null,
        bankAccountNo: tAcc.trim() || null,
        mobileMoneyNumber: tMomo.trim() || null,
        ...(editingTrn ? { isActive: tActive } : {}),
      };
      if (editingTrn) {
        await api.put(`/transporters/${editingTrn.id}`, payload);
        setSuccess(`Transporter "${payload.businessName}" updated.`);
      } else {
        await api.post('/transporters', payload);
        setSuccess(`Transporter "${payload.businessName}" registered. Upload compliance documents for verification.`);
      }
      setTrnModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save transporter.');
    } finally {
      setSavingTrn(false);
    }
  };

  const openDocsModal = async (trn: Transporter) => {
    setDocsTrn(trn);
    try {
      const res = await api.get<{ data: TransporterDoc[] }>(`/transporters/${trn.id}/documents`);
      setTrnDocs(res.data || []);
    } catch {
      setTrnDocs([]);
    }
  };

  const handleUploadDoc = async (e: FormEvent) => {
    e.preventDefault();
    if (!docsTrn || !tdFile) return;
    setError(null);
    setUploadingTrnDoc(true);
    try {
      const fd = new FormData();
      fd.append('file', tdFile);
      fd.append('docType', tdType);
      fd.append('title', tdTitle.trim() || tdFile.name);
      if (tdRef.trim()) fd.append('documentNumber', tdRef.trim());
      if (tdExpiry) fd.append('expiryDate', tdExpiry);
      await api.upload(`/transporters/${docsTrn.id}/documents`, fd);
      setTdFile(null);
      setTdTitle('');
      setTdRef('');
      setTdExpiry('');
      setSuccess('Compliance document uploaded.');
      await openDocsModal(docsTrn);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to upload document.');
    } finally {
      setUploadingTrnDoc(false);
    }
  };

  const handleVerifyDecision = async (e: FormEvent) => {
    e.preventDefault();
    if (!verifyTrn) return;
    setError(null);
    setSavingVerify(true);
    try {
      await api.patch(`/transporters/${verifyTrn.id}/verify`, {
        verificationStatus: vStatus,
        verificationNotes: vNotes || null,
      });
      setVerifyTrn(null);
      setVNotes('');
      setSuccess(`${verifyTrn.businessName} marked ${vStatus.replace(/_/g, ' ')}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification update failed.');
    } finally {
      setSavingVerify(false);
    }
  };

  const handleSaveDriver = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingDrv(true);
    try {
      const payload = {
        transporterId: dTrnId,
        vehicleId: dVehId || null,
        name: dName.trim(),
        phone: dPhone.trim(),
        licenseNo: dLic.trim(),
        licenseExpiry: dLicExp || null,
        status: dStatus,
        ...(editingDrv ? { isActive: dStatus !== 'INACTIVE' } : {}),
      };
      if (editingDrv) {
        await api.put(`/drivers/${editingDrv.id}`, payload);
        setSuccess(`Driver "${payload.name}" updated.`);
      } else {
        await api.post('/drivers', payload);
        setSuccess(`Driver "${payload.name}" registered.`);
      }
      setDrvModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save driver.');
    } finally {
      setSavingDrv(false);
    }
  };

  const handleSaveVehicle = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingVeh(true);
    try {
      const payload = {
        transporterId: vTrnId,
        registrationNo: vReg.trim().toUpperCase(),
        type: vType,
        make: vMake.trim() || null,
        capacityTonnes: Number(vCap || 30),
        insuranceExpiry: vInsExp || null,
        fitnessExpiry: vFitExp || null,
        status: vehStatus,
      };
      if (editingVeh) {
        await api.put(`/vehicles/${editingVeh.id}`, payload);
        setSuccess(`Vehicle ${payload.registrationNo} updated.`);
      } else {
        await api.post('/vehicles', payload);
        setSuccess(`Vehicle ${payload.registrationNo} registered.`);
      }
      setVehModalOpen(false);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save vehicle.');
    } finally {
      setSavingVeh(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredTransporters = transporters.filter(
    (t) =>
      !q ||
      t.businessName.toLowerCase().includes(q) ||
      (t.contactPerson || '').toLowerCase().includes(q) ||
      (t.operatingRegions || '').toLowerCase().includes(q) ||
      (t.availableRoutes || '').toLowerCase().includes(q)
  );
  const filteredDrivers = drivers.filter(
    (d) =>
      !q ||
      d.name.toLowerCase().includes(q) ||
      d.phone.toLowerCase().includes(q) ||
      d.licenseNo.toLowerCase().includes(q) ||
      d.transporterName.toLowerCase().includes(q) ||
      (d.vehicleReg || '').toLowerCase().includes(q)
  );
  const filteredVehicles = vehicles.filter(
    (v) =>
      !q ||
      v.registrationNo.toLowerCase().includes(q) ||
      v.transporterName.toLowerCase().includes(q) ||
      v.type.toLowerCase().includes(q)
  );

  const driverVehicleOptions = vehicles.filter((v) => v.transporterId === dTrnId);
  const verifiedCount = transporters.filter((t) => t.verificationStatus === 'VERIFIED' && t.isActive).length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Transporters & Drivers"
        subtitle={`${verifiedCount} verified carriers · ${drivers.length} drivers · ${vehicles.length} vehicles`}
        action={
          (canOperate || (canManageFleet && tab !== 'transporters')) && (
            <div className="flex flex-wrap gap-2">
              {canOperate && tab === 'transporters' && (
                <Button variant="accent" onClick={openNewTransporter}>
                  <Plus size={15} /> Add Transporter
                </Button>
              )}
              {canManageFleet && tab === 'drivers' && (
                <Button variant="accent" onClick={openNewDriver}>
                  <Plus size={15} /> Add Driver
                </Button>
              )}
              {canManageFleet && tab === 'vehicles' && (
                <Button variant="accent" onClick={openNewVehicle}>
                  <Plus size={15} /> Add Vehicle
                </Button>
              )}
            </div>
          )
        }
      />

      {isTransporterPartner && (
        <SectionCard title="My Cargo Tracking Map" subtitle="Only shipments assigned to your transporter account. GPS pins appear while the assigned driver has enabled location sharing; otherwise the map shows recorded checkpoints or route corridors.">
          {cargoMapPoints.length > 0 ? (
            <CorridorMap
              points={cargoMapPoints}
              height={380}
              mobileHeight={280}
              gestureHandling="greedy"
              onSelectPoint={(p) => navigate(`/shipments/${p.id}`)}
            />
          ) : (
            <EmptyState title="No active assigned cargo" description="Active shipments assigned to your transporter account will appear here." />
          )}
          <p className="text-[11px] text-slate-500 mt-2">Tracking feed refreshes every 15 seconds.</p>
        </SectionCard>
      )}

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <TabBar
          activeId={tab}
          onChange={setTab}
          tabs={[
            { id: 'transporters', label: 'Transporters', icon: Building2, count: filteredTransporters.length },
            { id: 'drivers', label: 'Drivers', icon: Users, count: filteredDrivers.length },
            { id: 'vehicles', label: 'Vehicles', icon: Truck, count: filteredVehicles.length },
          ]}
        />
        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={includeInactive}
              onChange={(e) => setIncludeInactive(e.target.checked)}
            />
            <span>Show inactive</span>
          </label>
          <SearchBar
            value={search}
            onChange={setSearch}
            placeholder="Filter carrier, driver, or plate..."
            size="sm"
            className="w-full sm:w-64"
          />
        </div>
      </div>

      {/* TAB 1: TRANSPORTERS */}
      {tab === 'transporters' && (
        <SectionCard title="Carrier Partners" icon={Building2} noPadding>
          {loading && transporters.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading transporters...</div>
          ) : filteredTransporters.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No transporters found"
              description="Register carrier partners to assign them directly to cargo shipments."
              action={
                canOperate ? (
                  <Button variant="accent" size="sm" onClick={openNewTransporter}>
                    <Plus size={14} /> Add Transporter
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {filteredTransporters.map((t) => {
                  const vm = VERIFICATION_STATUS_META[t.verificationStatus] || { label: t.verificationStatus, tone: 'neutral' as const };
                  return (
                    <div key={t.id} className="p-3.5 space-y-1.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#0B1A2E]">{t.businessName}</p>
                          <p className="text-slate-500">{t.contactPerson || '—'} · {t.phone || '—'}</p>
                        </div>
                        <StatusText label={t.isActive ? vm.label : 'Inactive'} tone={t.isActive ? vm.tone : 'neutral'} />
                      </div>
                      <p className="text-slate-600">{t.operatingRegions || t.country}</p>
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        <Button size="sm" variant="secondary" onClick={() => openDocsModal(t)}>
                          <FileText size={13} /> Docs ({t.documentCount})
                        </Button>
                        {isManagement && (
                          <Button size="sm" variant="soft" onClick={() => { setVerifyTrn(t); setVStatus('VERIFIED'); }}>
                            <ShieldCheck size={13} /> Verify
                          </Button>
                        )}
                        {canOperate && (
                          <Button size="sm" variant="ghost" onClick={() => openEditTransporter(t)}>
                            <Edit3 size={13} /> Edit
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Transporter</th>
                      <th className="px-4 py-2.5">Contact</th>
                      <th className="px-4 py-2.5">Regions</th>
                      <th className="px-4 py-2.5 text-right">Fleet</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTransporters.map((t) => {
                      const vm = VERIFICATION_STATUS_META[t.verificationStatus] || { label: t.verificationStatus, tone: 'neutral' as const };
                      return (
                        <tr key={t.id} className="hover:bg-[#F3F6FA]/60 transition-colors">
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <span className="w-8 h-8 rounded-full bg-[#E6ECF4] text-[#0B1A2E] flex items-center justify-center shrink-0">
                                <Building2 size={14} />
                              </span>
                              <div>
                                <p className="font-semibold text-[#0B1A2E]">{t.businessName}</p>
                                <p className="text-[11px] text-slate-400">{t.country}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="text-slate-800">{t.contactPerson || '—'}</p>
                            <p className="font-mono text-slate-500">{t.phone || '—'}</p>
                          </td>
                          <td className="px-4 py-2.5 text-slate-600 min-w-[160px] break-words">
                            <p>{t.operatingRegions || t.availableRoutes || '—'}</p>
                            {t.operatingRegions && t.availableRoutes && (
                              <p className="text-[11px] text-slate-400 mt-0.5">{t.availableRoutes}</p>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {t.driverCount} drivers · {t.vehicleCount} vehicles
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusText label={t.isActive ? vm.label : 'Inactive'} tone={t.isActive ? vm.tone : 'neutral'} />
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              <Button size="sm" variant="secondary" onClick={() => openDocsModal(t)}>
                                <FileText size={13} /> Docs ({t.documentCount})
                              </Button>
                              {isManagement && (
                                <Button size="sm" variant="soft" onClick={() => { setVerifyTrn(t); setVStatus('VERIFIED'); }}>
                                  <ShieldCheck size={13} /> Verify
                                </Button>
                              )}
                              {canOperate && (
                                <Button size="sm" variant="ghost" onClick={() => openEditTransporter(t)}>
                                  <Edit3 size={13} />
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </SectionCard>
      )}

      {/* TAB 2: DRIVERS */}
      {tab === 'drivers' && (
        <SectionCard title="Fleet Drivers" icon={Users} noPadding>
          {filteredDrivers.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No drivers registered"
              description="Add drivers linked to a transporter company and optionally assign their primary vehicle."
              action={
                canManageFleet && transporters.length > 0 ? (
                  <Button variant="accent" size="sm" onClick={openNewDriver}>
                    <Plus size={14} /> Add Driver
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {filteredDrivers.map((d) => {
                  const meta = DRIVER_STATUS_META[d.status] || { label: d.status, tone: 'neutral' as const };
                  return (
                    <div key={d.id} className="p-3.5 space-y-1 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#0B1A2E]">{d.name}</p>
                          <p className="text-slate-500">{d.transporterName}</p>
                        </div>
                        <StatusText label={meta.label} tone={meta.tone} />
                      </div>
                      <p className="font-mono text-slate-600">{d.phone} · Licence {d.licenseNo}</p>
                      <div className="flex items-center justify-between pt-0.5">
                        <span className="font-mono text-slate-500">
                          Vehicle: {d.vehicleReg || 'Unassigned'}
                        </span>
                        {canManageFleet && (
                          <Button size="sm" variant="ghost" onClick={() => openEditDriver(d)}>
                            <Edit3 size={13} /> Edit
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Driver</th>
                      <th className="px-4 py-2.5">Transporter &amp; Licence</th>
                      <th className="px-4 py-2.5">Vehicle &amp; Active Trip</th>
                      <th className="px-4 py-2.5">Availability</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDrivers.map((d) => {
                      const meta = DRIVER_STATUS_META[d.status] || { label: d.status, tone: 'neutral' as const };
                      return (
                        <tr key={d.id} className="hover:bg-[#F3F6FA]/60 transition-colors">
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <span className="w-8 h-8 rounded-full bg-[#E6ECF4] text-[#0B1A2E] flex items-center justify-center shrink-0">
                                <Users size={14} />
                              </span>
                              <div>
                                <p className="font-semibold text-[#0B1A2E]">{d.name}</p>
                                <p className="font-mono text-slate-500">{d.phone}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="text-slate-800">{d.transporterName}</p>
                            <p className="font-mono text-[11px] text-slate-400">
                              {d.licenseNo}{d.licenseExpiry ? ` · Exp ${formatDate(d.licenseExpiry)}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-700">
                            <p>{d.vehicleReg ? `${d.vehicleReg} (${d.vehicleType || ''})` : 'Unassigned'}</p>
                            {d.currentTrackingNumber && (
                              <Link to={`/shipments?search=${encodeURIComponent(d.currentTrackingNumber)}`} className="text-[11px] text-[#0B1A2E] font-semibold hover:underline">
                                {d.currentTrackingNumber}
                              </Link>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusText label={meta.label} tone={meta.tone} />
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {canManageFleet && (
                              <Button size="sm" variant="ghost" onClick={() => openEditDriver(d)}>
                                <Edit3 size={13} /> Edit
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </SectionCard>
      )}

      {/* TAB 3: VEHICLES */}
      {tab === 'vehicles' && (
        <SectionCard title="Fleet Vehicles" icon={Truck} noPadding>
          {filteredVehicles.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="No vehicles registered"
              description="Add carrier trucks or trailers with registration numbers and insurance expiry dates."
              action={
                canManageFleet && transporters.length > 0 ? (
                  <Button variant="accent" size="sm" onClick={openNewVehicle}>
                    <Plus size={14} /> Add Vehicle
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100">
                {filteredVehicles.map((v) => {
                  const meta = VEHICLE_STATUS_META[v.status] || { label: v.status, tone: 'neutral' as const };
                  return (
                    <div key={v.id} className="p-3.5 space-y-1 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono font-bold text-[#0B1A2E]">{v.registrationNo}</p>
                          <p className="text-slate-500">{v.transporterName}{v.make ? ` · ${v.make}` : ''}</p>
                        </div>
                        <StatusText label={meta.label} tone={meta.tone} />
                      </div>
                      <div className="flex items-center justify-between pt-0.5">
                        <span className="font-mono text-slate-600">
                          {v.type} · {v.capacityTonnes ?? '—'} T
                        </span>
                        {canManageFleet && (
                          <Button size="sm" variant="ghost" onClick={() => openEditVehicle(v)}>
                            <Edit3 size={13} /> Edit
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Vehicle</th>
                      <th className="px-4 py-2.5">Owner Transporter</th>
                      <th className="px-4 py-2.5">Capacity &amp; Expiry</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredVehicles.map((v) => {
                      const meta = VEHICLE_STATUS_META[v.status] || { label: v.status, tone: 'neutral' as const };
                      return (
                        <tr key={v.id} className="hover:bg-[#F3F6FA]/60 transition-colors">
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-2.5">
                              <span className="w-8 h-8 rounded-full bg-[#E6ECF4] text-[#0B1A2E] flex items-center justify-center shrink-0">
                                <Truck size={14} />
                              </span>
                              <div>
                                <p className="font-mono font-bold text-[#0B1A2E]">{v.registrationNo}</p>
                                {v.make && <p className="text-slate-500">{v.make}</p>}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">{v.transporterName}</td>
                          <td className="px-4 py-2.5 font-mono text-slate-700 tabular-nums">
                            <p>{v.type} · {v.capacityTonnes ?? '—'} T</p>
                            <p className="text-[11px] text-slate-400">
                              Ins {formatDate(v.insuranceExpiry)} · Fit {formatDate(v.fitnessExpiry)}
                            </p>
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusText label={meta.label} tone={meta.tone} />
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            {canManageFleet && (
                              <Button size="sm" variant="ghost" onClick={() => openEditVehicle(v)}>
                                <Edit3 size={13} /> Edit
                              </Button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </SectionCard>
      )}

      {/* Transporter Add/Edit Modal */}
      <Modal
        open={trnModalOpen}
        onClose={() => setTrnModalOpen(false)}
        title={editingTrn ? `Edit ${editingTrn.businessName}` : 'Register Transporter'}
        wide
      >
        <form onSubmit={handleSaveTransporter} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Business / Carrier Name" required>
              <input className="bcl-input" value={tName} onChange={(e) => setTName(e.target.value)} required />
            </FormField>
            <FormField label="Primary Contact Person">
              <input className="bcl-input" value={tContact} onChange={(e) => setTContact(e.target.value)} />
            </FormField>
            <FormField label="Phone">
              <input className="bcl-input font-mono" value={tPhone} onChange={(e) => setTPhone(e.target.value)} />
            </FormField>
            <FormField label="Email">
              <input type="email" className="bcl-input" value={tEmail} onChange={(e) => setTEmail(e.target.value)} />
            </FormField>
            <FormField label="Country">
              <input className="bcl-input" value={tCountry} onChange={(e) => setTCountry(e.target.value)} />
            </FormField>
            <FormField label="Operating Regions">
              <input className="bcl-input" value={tRegions} onChange={(e) => setTRegions(e.target.value)} placeholder="Uganda, Kenya, South Sudan" />
            </FormField>
            <FormField label="Primary Routes">
              <input className="bcl-input" value={tRoutes} onChange={(e) => setTRoutes(e.target.value)} placeholder="Mombasa - Kampala" />
            </FormField>
            <FormField label="Mobile Money Number">
              <input className="bcl-input font-mono" value={tMomo} onChange={(e) => setTMomo(e.target.value)} />
            </FormField>
            <FormField label="Bank Name">
              <input className="bcl-input" value={tBank} onChange={(e) => setTBank(e.target.value)} />
            </FormField>
            <FormField label="Bank Account Number">
              <input className="bcl-input font-mono" value={tAcc} onChange={(e) => setTAcc(e.target.value)} />
            </FormField>
          </div>
          {editingTrn && (
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={tActive} onChange={(e) => setTActive(e.target.checked)} />
              <span>Active partner (available for shipment assignment)</span>
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setTrnModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={savingTrn}>
              {savingTrn ? 'Saving...' : editingTrn ? 'Save Changes' : 'Register Transporter'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Compliance Docs Modal */}
      <Modal
        open={Boolean(docsTrn)}
        onClose={() => setDocsTrn(null)}
        title={docsTrn ? `Compliance Documents · ${docsTrn.businessName}` : 'Documents'}
        wide
      >
        <div className="space-y-4">
          {trnDocs.length === 0 ? (
            <EmptyState title="No compliance documents uploaded" description="Upload GIT insurance, carrier licence, or TIN certificate." />
          ) : (
            <div className="divide-y divide-slate-100 border border-black/[0.06] rounded-xl">
              {trnDocs.map((doc) => (
                <div key={doc.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#0B1A2E]">{doc.title}</p>
                    <p className="text-slate-500">
                      {TRANSPORTER_DOC_LABELS[doc.docType] || doc.docType}
                      {doc.documentNumber ? ` · #${doc.documentNumber}` : ''}
                      {doc.expiryDate ? ` · Exp ${formatDate(doc.expiryDate)}` : ''}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => openAuthenticatedFile(`/api/transporters/${docsTrn?.id}/documents/${doc.id}/file`)}
                  >
                    <Download size={13} /> View
                  </Button>
                </div>
              ))}
            </div>
          )}

          {canManageFleet && (
            <form onSubmit={handleUploadDoc} className="pt-3 border-t border-slate-100 space-y-3">
              <p className="text-xs font-bold text-[#0B1A2E]">Upload New Document</p>
              <div className="grid sm:grid-cols-2 gap-3">
                <FormField label="Document Type">
                  <select className="bcl-input" value={tdType} onChange={(e) => setTdType(e.target.value)}>
                    {Object.entries(TRANSPORTER_DOC_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </FormField>
                <FormField label="Document Title" required>
                  <input className="bcl-input" value={tdTitle} onChange={(e) => setTdTitle(e.target.value)} required />
                </FormField>
                <FormField label="Reference Number">
                  <input className="bcl-input font-mono" value={tdRef} onChange={(e) => setTdRef(e.target.value)} />
                </FormField>
                <FormField label="Expiry Date">
                  <input type="date" className="bcl-input font-mono" value={tdExpiry} onChange={(e) => setTdExpiry(e.target.value)} />
                </FormField>
              </div>
              <FormField label="Attach File (PDF / Image)" required>
                <input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp" onChange={(e) => setTdFile(e.target.files?.[0] || null)} required className="text-xs" />
              </FormField>
              <div className="flex justify-end">
                <Button type="submit" variant="accent" disabled={!tdFile || uploadingTrnDoc}>
                  <Upload size={13} /> {uploadingTrnDoc ? 'Uploading...' : 'Upload Document'}
                </Button>
              </div>
            </form>
          )}
        </div>
      </Modal>

      {/* Verify Transporter Modal */}
      <Modal
        open={Boolean(verifyTrn)}
        onClose={() => setVerifyTrn(null)}
        title={verifyTrn ? `Verify ${verifyTrn.businessName}` : 'Verify Transporter'}
      >
        <form onSubmit={handleVerifyDecision} className="space-y-3.5">
          <FormField label="Verification Status">
            <select className="bcl-input" value={vStatus} onChange={(e) => setVStatus(e.target.value as typeof vStatus)}>
              <option value="VERIFIED">Verified (Eligible for assignment)</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="REJECTED">Rejected</option>
            </select>
          </FormField>
          <FormField label="Verification Notes">
            <textarea rows={3} className="bcl-input" value={vNotes} onChange={(e) => setVNotes(e.target.value)} placeholder="Compliance notes..." />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setVerifyTrn(null)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={savingVerify}>
              {savingVerify ? 'Saving...' : 'Save Verification'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Driver Add/Edit Modal */}
      <Modal
        open={drvModalOpen}
        onClose={() => setDrvModalOpen(false)}
        title={editingDrv ? `Edit Driver · ${editingDrv.name}` : 'Add Driver'}
      >
        <form onSubmit={handleSaveDriver} className="space-y-3.5">
          {!editingDrv && (
            <FormField label="Transporter Company" required>
              <select className="bcl-input" value={dTrnId} onChange={(e) => { setDTrnId(e.target.value); setDVehId(''); }} required>
                <option value="">Select transporter...</option>
                {transporters.map((t) => (
                  <option key={t.id} value={t.id}>{t.businessName}</option>
                ))}
              </select>
            </FormField>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Driver Full Name" required>
              <input className="bcl-input" value={dName} onChange={(e) => setDName(e.target.value)} required />
            </FormField>
            <FormField label="Phone" required>
              <input className="bcl-input font-mono" value={dPhone} onChange={(e) => setDPhone(e.target.value)} required />
            </FormField>
            <FormField label="Driving Permit / Licence #" required>
              <input className="bcl-input font-mono" value={dLic} onChange={(e) => setDLic(e.target.value)} required />
            </FormField>
            <FormField label="Licence Expiry">
              <input type="date" className="bcl-input font-mono" value={dLicExp} onChange={(e) => setDLicExp(e.target.value)} />
            </FormField>
            <FormField label="Assigned Vehicle">
              <select className="bcl-input" value={dVehId} onChange={(e) => setDVehId(e.target.value)}>
                <option value="">Unassigned</option>
                {driverVehicleOptions.map((v) => (
                  <option key={v.id} value={v.id}>{v.registrationNo} ({v.type})</option>
                ))}
              </select>
            </FormField>
            <FormField label="Availability Status">
              <select className="bcl-input" value={dStatus} onChange={(e) => setDStatus(e.target.value as DriverRow['status'])}>
                <option value="AVAILABLE">Available</option>
                <option value="ON_TRIP">On Trip</option>
                <option value="OFF_DUTY">Off Duty</option>
                <option value="INACTIVE">Inactive</option>
              </select>
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDrvModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={savingDrv}>
              {savingDrv ? 'Saving...' : editingDrv ? 'Save Changes' : 'Add Driver'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Vehicle Add/Edit Modal */}
      <Modal
        open={vehModalOpen}
        onClose={() => setVehModalOpen(false)}
        title={editingVeh ? `Edit Vehicle · ${editingVeh.registrationNo}` : 'Add Vehicle'}
      >
        <form onSubmit={handleSaveVehicle} className="space-y-3.5">
          {!editingVeh && (
            <FormField label="Owner Transporter" required>
              <select className="bcl-input" value={vTrnId} onChange={(e) => setVTrnId(e.target.value)} required>
                <option value="">Select transporter...</option>
                {transporters.map((t) => (
                  <option key={t.id} value={t.id}>{t.businessName}</option>
                ))}
              </select>
            </FormField>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Registration Number" required>
              <input className="bcl-input font-mono uppercase" value={vReg} onChange={(e) => setVReg(e.target.value)} placeholder="UBH 412K" required />
            </FormField>
            <FormField label="Vehicle Type">
              <select className="bcl-input" value={vType} onChange={(e) => setVType(e.target.value)}>
                {VEHICLE_TYPES.map((vt) => (
                  <option key={vt} value={vt}>{vt.replace(/_/g, ' ')}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Make / Model">
              <input className="bcl-input" value={vMake} onChange={(e) => setVMake(e.target.value)} placeholder="Mercedes Actros" />
            </FormField>
            <FormField label="Capacity (Tonnes)" required>
              <input type="number" min={0.5} step="0.5" className="bcl-input font-mono" value={vCap} onChange={(e) => setVCap(e.target.value)} required />
            </FormField>
            <FormField label="Insurance Expiry">
              <input type="date" className="bcl-input font-mono" value={vInsExp} onChange={(e) => setVInsExp(e.target.value)} />
            </FormField>
            <FormField label="Fitness Expiry">
              <input type="date" className="bcl-input font-mono" value={vFitExp} onChange={(e) => setVFitExp(e.target.value)} />
            </FormField>
          </div>
          {editingVeh && (
            <FormField label="Vehicle Status">
              <select className="bcl-input" value={vehStatus} onChange={(e) => setVehStatus(e.target.value as VehicleRow['status'])}>
                <option value="AVAILABLE">Available</option>
                <option value="IN_TRANSIT">In Transit</option>
                <option value="MAINTENANCE">Maintenance</option>
                <option value="OUT_OF_SERVICE">Out of Service</option>
              </select>
            </FormField>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setVehModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={savingVeh}>
              {savingVeh ? 'Saving...' : editingVeh ? 'Save Changes' : 'Register Vehicle'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
