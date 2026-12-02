import { Award, CheckCircle2, Download, FileCheck, FileText, Plus, ShieldAlert, ShieldCheck, Star, Truck, Upload, Users } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { PiloTabHero } from '../components/PiloTabHero';
import { AlertBanner, Button, EmptyState, FormField, Modal, SectionCard, StatusText } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { useRegisterTabCreateAction } from '../lib/tabAction';
import {
  CURRENCIES,
  FINANCIAL_STATUS_META,
  formatDate,
  formatMoney,
  formatUgx,
  SHIPMENT_MODES,
  TRANSPORTER_DOC_LABELS,
  VEHICLE_TYPES,
  VERIFICATION_STATUS_META,
} from '../lib/format';

interface Transporter {
  id: string;
  businessName: string;
  contactPerson: string;
  phone: string;
  email?: string | null;
  operatingRegions?: string | null;
  country: string;
  operatingPermitNo?: string | null;
  availableRoutes?: string | null;
  bankName?: string | null;
  bankAccountNo?: string | null;
  mobileMoneyNumber?: string | null;
  verificationStatus: string;
  verificationNotes?: string | null;
  rating: number;
  completedJobsCount: number;
  onTimeJobsCount: number;
  vehicleCount: number;
  driverCount: number;
  documentCount: number;
}

interface TransporterDoc {
  id: string;
  docType: string;
  title: string;
  documentNumber?: string | null;
  expiryDate?: string | null;
  verificationStatus: string;
  originalName: string;
}

interface RfqBid {
  id: string;
  transporterId: string;
  transporterName: string;
  verificationStatus: string;
  rating: number;
  completedJobsCount: number;
  onTimeJobsCount: number;
  docsCount: number;
  quotedAmount: number;
  currency: string;
  exchangeRate: number;
  convertedAmountUgx: number;
  estimatedTransitDays?: number | null;
  proposedVehicleType?: string | null;
  notes?: string | null;
  status: string;
}

interface RfqRow {
  id: string;
  rfqNumber: string;
  title: string;
  trackingNumber?: string | null;
  customerName?: string | null;
  originLocation: string;
  originCountry: string;
  destLocation: string;
  destCountry: string;
  transportMode: string;
  vehicleType: string;
  pickupDate: string;
  targetBudget?: number | null;
  currency: string;
  status: string;
  recommendedBidId?: string | null;
  awardedBidId?: string | null;
  approvalNotes?: string | null;
  approvedByName?: string | null;
  invitations: Array<{ id: string; transporterId: string; businessName: string; status: string }>;
  bids: RfqBid[];
}

interface AssignmentRow {
  id: string;
  assignmentNumber: string;
  trackingNumber: string;
  originCity: string;
  destCity: string;
  transporterId: string;
  transporterName: string;
  vehicleId?: string | null;
  vehicleReg?: string | null;
  driverId?: string | null;
  driverName?: string | null;
  agreedAmount: number | null;
  convertedAmountUgx: number | null;
  currency: string;
  awardMethod: string;
  approvalRationale?: string | null;
  status: string;
  performanceRating?: number | null;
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
  comesaPermitExpiry?: string | null;
  status: string;
}

interface DriverRow {
  id: string;
  transporterId: string;
  transporterName: string;
  name: string;
  phone: string;
  licenseNo: string;
  licenseExpiry?: string | null;
  status: string;
}

interface ShipmentOpt {
  id: string;
  trackingNumber: string;
  originCity: string;
  destCity: string;
  customerId: string;
  customerName: string;
}

export function TransportersProcurementPage() {
  const { hasRole } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const isManagement = hasRole('SUPER_ADMIN', 'MANAGEMENT');
  const canOperate = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS');

  const [tab, setTab] = useState<'transporters' | 'rfqs' | 'assignments' | 'resources'>('rfqs');
  const didAutoTabRef = useRef(false);
  const [transporters, setTransporters] = useState<Transporter[]>([]);
  const [rfqs, setRfqs] = useState<RfqRow[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRow[]>([]);
  const [vehicles, setVehicles] = useState<VehicleRow[]>([]);
  const [drivers, setDrivers] = useState<DriverRow[]>([]);
  const [shipments, setShipments] = useState<ShipmentOpt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modals
  const [newTrnOpen, setNewTrnOpen] = useState(false);
  const [docsModalTrn, setDocsModalTrn] = useState<Transporter | null>(null);
  const [trnDocs, setTrnDocs] = useState<TransporterDoc[]>([]);
  const [verifyTrn, setVerifyTrn] = useState<Transporter | null>(null);
  const [newRfqOpen, setNewRfqOpen] = useState(false);
  const [bidRfq, setBidRfq] = useState<RfqRow | null>(null);
  const [approveTarget, setApproveTarget] = useState<{ rfq: RfqRow; bid: RfqBid } | null>(null);
  const [dispatchAsg, setDispatchAsg] = useState<AssignmentRow | null>(null);
  const [rateAsg, setRateAsg] = useState<AssignmentRow | null>(null);
  const [newVehOpen, setNewVehOpen] = useState(false);
  const [newDrvOpen, setNewDrvOpen] = useState(false);

  // Forms
  const [tName, setTName] = useState('');
  const [tContact, setTContact] = useState('');
  const [tPhone, setTPhone] = useState('+256');
  const [tEmail, setTEmail] = useState('');
  const [tCity, setTCity] = useState('Kampala');
  const [tCountry, setTCountry] = useState('Uganda');
  const [tRoutes, setTRoutes] = useState('Mombasa - Kampala, Malaba - Kampala');
  const [tBank, setTBank] = useState('');
  const [tAcc, setTAcc] = useState('');
  const [tMomo, setTMomo] = useState('');

  // Verify form
  const [vStatus, setVStatus] = useState<'VERIFIED' | 'SUSPENDED' | 'REJECTED'>('VERIFIED');
  const [vNotes, setVNotes] = useState('');

  // Transporter compliance doc upload
  const [tdType, setTdType] = useState('GOODS_IN_TRANSIT_INSURANCE');
  const [tdTitle, setTdTitle] = useState('');
  const [tdRef, setTdRef] = useState('');
  const [tdExpiry, setTdExpiry] = useState('');
  const [tdFile, setTdFile] = useState<File | null>(null);

  // New RFQ form
  const [rfqTitle, setRfqTitle] = useState('');
  const [rfqShipmentId, setRfqShipmentId] = useState('');
  const [rfqOrigin, setRfqOrigin] = useState('Port of Mombasa');
  const [rfqOriginCountry, setRfqOriginCountry] = useState('Kenya');
  const [rfqDest, setRfqDest] = useState('Kampala ICD');
  const [rfqDestCountry, setRfqDestCountry] = useState('Uganda');
  const [rfqMode, setRfqMode] = useState('ROAD');
  const [rfqVehicleType, setRfqVehicleType] = useState('TRAILER');
  const [rfqWeight, setRfqWeight] = useState('22000');
  const [rfqPickup, setRfqPickup] = useState(new Date().toISOString().slice(0, 10));
  const [rfqBudget, setRfqBudget] = useState('5000000');
  const [rfqInvited, setRfqInvited] = useState<string[]>([]);

  // Record bid form
  const [bidTransporterId, setBidTransporterId] = useState('');
  const [bidAmount, setBidAmount] = useState('');
  const [bidCurrency, setBidCurrency] = useState('UGX');
  const [bidFx, setBidFx] = useState('1');
  const [bidDays, setBidDays] = useState('3');
  const [bidVehicle, setBidVehicle] = useState('40ft Trailer');
  const [bidNotes, setBidNotes] = useState('');

  // Approve bid form
  const [approvalRationale, setApprovalRationale] = useState('');

  // Dispatch vehicle & driver form
  const [selVehId, setSelVehId] = useState('');
  const [selDrvId, setSelDrvId] = useState('');

  // Rating form
  const [ratingVal, setRatingVal] = useState('5');
  const [ratingNotes, setRatingNotes] = useState('');
  const [ratingOnTime, setRatingOnTime] = useState(true);

  // Add vehicle & driver forms
  const [vTrnId, setVTrnId] = useState('');
  const [vReg, setVReg] = useState('');
  const [vType, setVType] = useState('TRAILER');
  const [vMake, setVMake] = useState('');
  const [vCap, setVCap] = useState('30');
  const [vInsExp, setVInsExp] = useState('');

  const [dTrnId, setDTrnId] = useState('');
  const [dName, setDName] = useState('');
  const [dPhone, setDPhone] = useState('+256');
  const [dLic, setDLic] = useState('');
  const [dLicExp, setDLicExp] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [tRes, rRes, aRes, vRes, dRes, sRes] = await Promise.all([
        api.get<{ data: Transporter[] }>('/transporters'),
        api.get<{ data: RfqRow[] }>('/procurement/rfqs'),
        api.get<{ data: AssignmentRow[] }>('/procurement/assignments'),
        api.get<{ data: VehicleRow[] }>('/vehicles'),
        api.get<{ data: DriverRow[] }>('/drivers'),
        api.get<{ data: ShipmentOpt[] }>('/shipments'),
      ]);
      setTransporters(tRes.data || []);
      setRfqs(rRes.data || []);
      setAssignments(aRes.data || []);
      setVehicles(vRes.data || []);
      setDrivers(dRes.data || []);
      setShipments(sRes.data || []);
      if (!didAutoTabRef.current) {
        didAutoTabRef.current = true;
        if ((tRes.data || []).length === 0 && (rRes.data || []).length === 0 && !searchParams.get('new')) {
          setTab('transporters');
        }
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load procurement data.');
    }
  }, [searchParams]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const newAction = searchParams.get('new');
    if (!newAction) return;
    if (newAction === 'transporter' && canOperate) {
      setTab('transporters');
      setNewTrnOpen(true);
    } else if (newAction === 'rfq' && canOperate) {
      setTab('rfqs');
      setNewRfqOpen(true);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, canOperate]);

  useRegisterTabCreateAction(
    canOperate
      ? tab === 'transporters'
        ? { label: 'Add Carrier', onTrigger: () => setNewTrnOpen(true) }
        : tab === 'resources'
          ? {
              label: 'Add Vehicle',
              onTrigger: () => {
                setVTrnId(transporters[0]?.id || '');
                setNewVehOpen(true);
              },
            }
          : { label: 'Publish RFQ', onTrigger: () => setNewRfqOpen(true) }
      : null,
    [canOperate, tab, transporters]
  );

  const verifiedTransporters = transporters.filter((t) => t.verificationStatus === 'VERIFIED');

  const openDocsModal = async (t: Transporter) => {
    setDocsModalTrn(t);
    try {
      const res = await api.get<{ data: TransporterDoc[] }>(`/transporters/${t.id}/documents`);
      setTrnDocs(res.data || []);
    } catch {
      setTrnDocs([]);
    }
  };

  const handleCreateTransporter = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/transporters', {
        businessName: tName,
        contactPerson: tContact,
        phone: tPhone,
        email: tEmail || null,
        operatingRegions: tCity || null,
        country: tCountry,
        availableRoutes: tRoutes || null,
        bankName: tBank || null,
        bankAccountNo: tAcc || null,
        mobileMoneyNumber: tMomo || null,
      });
      setNewTrnOpen(false);
      setTName('');
      setTContact('');
      setSuccess('Transporter registered as PENDING VERIFICATION. Verify compliance documents before inviting to RFQs.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to register transporter.');
    }
  };

  const handleUploadTrnDoc = async (e: FormEvent) => {
    e.preventDefault();
    if (!docsModalTrn || !tdFile) return;
    setError(null);
    const fd = new FormData();
    fd.append('file', tdFile);
    fd.append('docType', tdType);
    fd.append('title', tdTitle);
    if (tdRef) fd.append('documentNumber', tdRef);
    if (tdExpiry) fd.append('expiryDate', tdExpiry);
    try {
      await api.upload(`/transporters/${docsModalTrn.id}/documents`, fd);
      setTdTitle('');
      setTdRef('');
      setTdExpiry('');
      setTdFile(null);
      setSuccess('Compliance document uploaded.');
      await openDocsModal(docsModalTrn);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Compliance upload failed.');
    }
  };

  const handleVerifyTransporter = async (e: FormEvent) => {
    e.preventDefault();
    if (!verifyTrn) return;
    setError(null);
    try {
      await api.patch(`/transporters/${verifyTrn.id}/verify`, {
        verificationStatus: vStatus,
        verificationNotes: vNotes || null,
      });
      setVerifyTrn(null);
      setVNotes('');
      setSuccess(`${verifyTrn.businessName} status updated to ${vStatus}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    }
  };

  const handleCreateRfq = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const shp = shipments.find((s) => s.id === rfqShipmentId);
    try {
      await api.post('/procurement/rfqs', {
        title: rfqTitle,
        shipmentId: rfqShipmentId || null,
        customerId: shp?.customerId || null,
        originLocation: rfqOrigin,
        originCountry: rfqOriginCountry,
        destLocation: rfqDest,
        destCountry: rfqDestCountry,
        transportMode: rfqMode,
        vehicleType: rfqVehicleType,
        weightKg: rfqWeight ? Number(rfqWeight) : null,
        pickupDate: rfqPickup,
        targetBudget: rfqBudget ? Number(rfqBudget) : null,
        currency: 'UGX',
        invitedTransporterIds: rfqInvited,
      });
      setNewRfqOpen(false);
      setRfqTitle('');
      setRfqInvited([]);
      setSuccess('RFQ published and verified transporters notified.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create RFQ.');
    }
  };

  const handleSubmitBid = async (e: FormEvent) => {
    e.preventDefault();
    if (!bidRfq) return;
    setError(null);
    try {
      await api.post(`/procurement/rfqs/${bidRfq.id}/bids`, {
        transporterId: bidTransporterId,
        quotedAmount: Number(bidAmount),
        currency: bidCurrency,
        exchangeRate: bidCurrency === 'UGX' ? 1 : Number(bidFx) || 1,
        estimatedTransitDays: Number(bidDays) || null,
        proposedVehicleType: bidVehicle || null,
        notes: bidNotes || null,
      });
      setBidRfq(null);
      setBidAmount('');
      setBidNotes('');
      setSuccess('Transporter quotation recorded for comparison.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record bid.');
    }
  };

  const handleRecommendBid = async (rfqId: string, bidId: string) => {
    setError(null);
    try {
      await api.post(`/procurement/rfqs/${rfqId}/recommend/${bidId}`, {
        approvalNotes: 'Recommended by Operations based on route experience and competitive pricing.',
      });
      setSuccess('Bid recommended to Management for formal approval.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to recommend bid.');
    }
  };

  const handleApproveAward = async (e: FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    setError(null);
    try {
      await api.post(`/procurement/rfqs/${approveTarget.rfq.id}/approve/${approveTarget.bid.id}`, {
        approvalRationale,
      });
      setApproveTarget(null);
      setApprovalRationale('');
      setSuccess(`Approved & awarded to ${approveTarget.bid.transporterName}. Contract assignment created.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to approve transporter bid.');
    }
  };

  const handleDispatchSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!dispatchAsg) return;
    setError(null);
    try {
      await api.patch(`/procurement/assignments/${dispatchAsg.id}/dispatch`, {
        vehicleId: selVehId,
        driverId: selDrvId,
      });
      setDispatchAsg(null);
      setSelVehId('');
      setSelDrvId('');
      setSuccess('Transporter vehicle & driver dispatched to shipment leg.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Dispatch assignment failed.');
    }
  };

  const handleRateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rateAsg) return;
    setError(null);
    try {
      await api.patch(`/procurement/assignments/${rateAsg.id}/rate`, {
        performanceRating: Number(ratingVal),
        performanceNotes: ratingNotes || null,
        wasOnTime: ratingOnTime,
      });
      setRateAsg(null);
      setRatingNotes('');
      setSuccess('Transporter scorecard rating updated.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save rating.');
    }
  };

  const handleCreateVehicle = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/vehicles', {
        transporterId: vTrnId,
        registrationNo: vReg,
        type: vType,
        make: vMake || null,
        capacityTonnes: vCap ? Number(vCap) : null,
        insuranceExpiry: vInsExp || null,
      });
      setNewVehOpen(false);
      setVReg('');
      setSuccess('Partner vehicle registered.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to register vehicle.');
    }
  };

  const handleCreateDriver = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/drivers', {
        transporterId: dTrnId,
        name: dName,
        phone: dPhone,
        licenseNo: dLic,
        licenseExpiry: dLicExp || null,
      });
      setNewDrvOpen(false);
      setDName('');
      setDLic('');
      setSuccess('Partner driver registered.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to register driver.');
    }
  };

  const openRfqsCount = rfqs.filter((r) => ['OPEN', 'QUOTED'].includes(r.status)).length;
  const dispatchedCount = assignments.filter((a) => Boolean(a.vehicleId && a.driverId)).length;
  const verifiedPct = transporters.length > 0 ? Math.round((verifiedTransporters.length / transporters.length) * 100) : 0;

  return (
    <div className="space-y-4">
      <PiloTabHero
        title="Transporters & Procurement"
        subtitle="Verified transport partners, competitive RFQs & fleet dispatch"
        primaryAction={
          canOperate
            ? tab === 'transporters'
              ? {
                  title: 'Register Transporter',
                  subtitle: `${transporters.length} carrier(s) · ${verifiedTransporters.length} verified`,
                  onClick: () => setNewTrnOpen(true),
                }
              : tab === 'resources'
                ? {
                    title: 'Add partner vehicle',
                    subtitle: 'Register truck plate, capacity & insurance',
                    onClick: () => {
                      setVTrnId(verifiedTransporters[0]?.id || transporters[0]?.id || '');
                      setNewVehOpen(true);
                    },
                  }
                : {
                    title: 'Publish Transport RFQ',
                    subtitle: `${verifiedTransporters.length} verified partner(s) eligible`,
                    onClick: () => setNewRfqOpen(true),
                  }
            : undefined
        }
        leftMetric={{
          value: tab === 'resources' ? `${vehicles.length}/${drivers.length}` : assignments.length,
          label: tab === 'resources' ? 'Trucks / Drivers' : 'Awarded Contracts',
          subtext: `${dispatchedCount} dispatched (${openRfqsCount} open RFQs)`,
        }}
        rightMetric={{
          value: `${verifiedPct}%`,
          label: 'Verified Partners',
          subtext: `${verifiedTransporters.length} of ${transporters.length} cleared`,
          progressPct: verifiedPct,
        }}
        tabs={[
          { id: 'rfqs', label: 'Competitive RFQs', icon: FileText, badge: rfqs.length },
          { id: 'transporters', label: 'Transporters', icon: ShieldCheck, badge: transporters.length },
          { id: 'assignments', label: 'Contracts', icon: Truck, badge: assignments.length },
          { id: 'resources', label: 'Fleet & Drivers', icon: Users, badge: vehicles.length + drivers.length },
        ]}
        activeTab={tab}
        onTabChange={(id) => setTab(id as typeof tab)}
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      {/* TAB 1: COMPETITIVE RFQs & MANAGEMENT APPROVAL */}
      {tab === 'rfqs' && (
        <div className="space-y-5">
          {rfqs.length === 0 ? (
            <SectionCard>
              <EmptyState
                title="No transport RFQs published yet"
                description={
                  verifiedTransporters.length === 0
                    ? 'Start by registering and verifying at least one independent transporter partner so you can invite them to quote.'
                    : 'Invite verified transporters to submit competitive bids on your first cargo corridor.'
                }
                action={
                  canOperate ? (
                    verifiedTransporters.length === 0 ? (
                      <Button
                        size="sm"
                        onClick={() => {
                          setTab('transporters');
                          setNewTrnOpen(true);
                        }}
                      >
                        <Plus size={13} /> Register First Transporter
                      </Button>
                    ) : (
                      <Button size="sm" onClick={() => setNewRfqOpen(true)}>
                        <Plus size={13} /> Publish First RFQ
                      </Button>
                    )
                  ) : undefined
                }
              />
            </SectionCard>
          ) : (
            rfqs.map((rfq) => {
              const st = FINANCIAL_STATUS_META[rfq.status] || { label: rfq.status, tone: 'neutral' as const };
              return (
                <SectionCard
                  key={rfq.id}
                  title={`${rfq.rfqNumber} · ${rfq.title}`}
                  subtitle={`${rfq.originLocation} (${rfq.originCountry}) → ${rfq.destLocation} (${rfq.destCountry}) · Pickup ${formatDate(rfq.pickupDate)} · ${rfq.vehicleType}`}
                  action={
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusText label={st.label} tone={st.tone} />
                      {canOperate && ['OPEN', 'QUOTED'].includes(rfq.status) && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setBidRfq(rfq);
                            setBidTransporterId(verifiedTransporters[0]?.id || '');
                          }}
                        >
                          <Plus size={13} /> Record Bid
                        </Button>
                      )}
                    </div>
                  }
                >
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-4 text-xs text-slate-600">
                      {rfq.trackingNumber && (
                        <span>
                          Shipment: <strong className="font-mono text-slate-900">{rfq.trackingNumber}</strong>
                        </span>
                      )}
                      {rfq.targetBudget ? (
                        <span>
                          Target Budget: <strong className="font-mono text-slate-900">{formatMoney(rfq.targetBudget, rfq.currency)}</strong>
                        </span>
                      ) : null}
                      <span>
                        Invited Verified Partners:{' '}
                        <strong className="text-slate-900">{rfq.invitations.map((i) => i.businessName).join(', ') || '—'}</strong>
                      </span>
                    </div>

                    {rfq.bids.length === 0 ? (
                      <p className="text-xs text-slate-500 py-3">Awaiting competing quotations from invited verified transporters.</p>
                    ) : (
                      <>
                        <div className="md:hidden divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                          {rfq.bids.map((b) => {
                            const bst = FINANCIAL_STATUS_META[b.status] || { label: b.status, tone: 'neutral' as const };
                            const isRec = rfq.recommendedBidId === b.id;
                            const onTimePct = b.completedJobsCount > 0 ? Math.round((b.onTimeJobsCount / b.completedJobsCount) * 100) : null;
                            return (
                              <div key={b.id} className={`p-3.5 space-y-2 text-xs ${b.status === 'AWARDED' ? 'bg-emerald-50/50' : 'bg-white'}`}>
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="font-semibold text-slate-900 truncate">{b.transporterName}</p>
                                    {isRec && <p className="text-[11px] font-semibold text-amber-700">Recommended by Operations</p>}
                                  </div>
                                  <StatusText label={bst.label} tone={bst.tone} />
                                </div>
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                  <span className="font-mono font-bold text-[#0B1A2E]">
                                    {formatMoney(b.quotedAmount, b.currency)}
                                    {b.currency !== 'UGX' ? ` (≈ ${formatUgx(b.convertedAmountUgx)})` : ''}
                                  </span>
                                  <span className="font-mono text-slate-600">
                                    {b.estimatedTransitDays ? `${b.estimatedTransitDays}d` : '—'} · {b.proposedVehicleType || 'Standard'}
                                  </span>
                                </div>
                                <p className="font-mono text-slate-500">
                                  {b.rating > 0 ? `${b.rating.toFixed(1)}/5` : 'New'} · {b.completedJobsCount} jobs
                                  {onTimePct != null ? ` (${onTimePct}% on-time)` : ''} · {b.docsCount} docs
                                </p>
                                {['OPEN', 'QUOTED'].includes(rfq.status) && (
                                  <div className="flex flex-wrap items-center gap-2 pt-1">
                                    {canOperate && !isRec && (
                                      <Button size="sm" variant="secondary" onClick={() => handleRecommendBid(rfq.id, b.id)}>
                                        Recommend
                                      </Button>
                                    )}
                                    {isManagement && (
                                      <Button
                                        size="sm"
                                        onClick={() => {
                                          setApproveTarget({ rfq, bid: b });
                                          setApprovalRationale('');
                                        }}
                                      >
                                        <Award size={13} /> Management Approve
                                      </Button>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>

                        <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-md">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                            <tr>
                              <th className="px-3.5 py-2.5 font-medium">Verified Transporter</th>
                              <th className="px-3.5 py-2.5 font-medium">Reliability &amp; Docs</th>
                              <th className="px-3.5 py-2.5 font-medium text-right">Quoted Price</th>
                              <th className="px-3.5 py-2.5 font-medium">Transit &amp; Equipment</th>
                              <th className="px-3.5 py-2.5 font-medium">Status</th>
                              <th className="px-3.5 py-2.5 font-medium text-right">Decision</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {rfq.bids.map((b) => {
                              const bst = FINANCIAL_STATUS_META[b.status] || { label: b.status, tone: 'neutral' as const };
                              const isRec = rfq.recommendedBidId === b.id;
                              const onTimePct = b.completedJobsCount > 0 ? Math.round((b.onTimeJobsCount / b.completedJobsCount) * 100) : null;
                              return (
                                <tr key={b.id} className={b.status === 'AWARDED' ? 'bg-emerald-50/50' : ''}>
                                  <td className="px-3.5 py-3">
                                    <p className="font-semibold text-slate-900">{b.transporterName}</p>
                                    {isRec && <p className="text-[11px] font-semibold text-amber-700 mt-0.5">Recommended by Operations</p>}
                                  </td>
                                  <td className="px-3.5 py-3 font-mono text-slate-700">
                                    {b.rating > 0 ? `${b.rating.toFixed(1)}/5` : 'New'} · {b.completedJobsCount} jobs
                                    {onTimePct != null ? ` (${onTimePct}% on-time)` : ''} · {b.docsCount} docs
                                  </td>
                                  <td className="px-3.5 py-3 text-right font-mono">
                                    <p className="font-bold text-slate-900">{formatMoney(b.quotedAmount, b.currency)}</p>
                                    {b.currency !== 'UGX' && <p className="text-[11px] text-slate-500">≈ {formatUgx(b.convertedAmountUgx)}</p>}
                                  </td>
                                  <td className="px-3.5 py-3 text-slate-600">
                                    <p>{b.estimatedTransitDays ? `${b.estimatedTransitDays} days` : '—'} · {b.proposedVehicleType || 'Standard'}</p>
                                    {b.notes && <p className="text-[11px] text-slate-500 mt-0.5">{b.notes}</p>}
                                  </td>
                                  <td className="px-3.5 py-3">
                                    <StatusText label={bst.label} tone={bst.tone} />
                                  </td>
                                  <td className="px-3.5 py-3 text-right">
                                    {['OPEN', 'QUOTED'].includes(rfq.status) && (
                                      <div className="inline-flex items-center gap-1.5">
                                        {canOperate && !isRec && (
                                          <Button size="sm" variant="secondary" onClick={() => handleRecommendBid(rfq.id, b.id)}>
                                            Recommend
                                          </Button>
                                        )}
                                        {isManagement && (
                                          <Button
                                            size="sm"
                                            onClick={() => {
                                              setApproveTarget({ rfq, bid: b });
                                              setApprovalRationale('');
                                            }}
                                          >
                                            <Award size={13} /> Management Approve
                                          </Button>
                                        )}
                                      </div>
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

                    {rfq.approvalNotes && (
                      <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded px-3.5 py-2.5">
                        <strong className="text-slate-900">Approval Rationale{rfq.approvedByName ? ` (${rfq.approvedByName})` : ''}:</strong>{' '}
                        {rfq.approvalNotes}
                      </p>
                    )}
                  </div>
                </SectionCard>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: TRANSPORTER DIRECTORY & VERIFICATION GATE */}
      {tab === 'transporters' && (
        <SectionCard
          title="Independent Transporter Network & Compliance Verification Gate"
          subtitle="Partners must hold VERIFIED compliance status (Registration, Insurance, Operating Permit) before receiving RFQs or cargo"
          action={
            canOperate && (
              <Button size="sm" variant="secondary" onClick={() => setNewTrnOpen(true)}>
                <Plus size={13} /> Add Transporter
              </Button>
            )
          }
          noPadding
        >
          {transporters.length === 0 ? (
            <EmptyState
              title="No independent transporters onboarded yet"
              description="Add your first fleet or logistics partner, upload their GIT insurance & operating permits, then verify them to receive RFQs."
              action={
                canOperate ? (
                  <Button size="sm" onClick={() => setNewTrnOpen(true)}>
                    <Plus size={13} /> Register First Transporter
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
          <div className="md:hidden divide-y divide-slate-100">
            {transporters.map((t) => {
              const vm = VERIFICATION_STATUS_META[t.verificationStatus] || { label: t.verificationStatus, tone: 'neutral' as const };
              return (
                <div key={t.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm text-[#0B1A2E]">{t.businessName}</p>
                      <p className="text-slate-500">{[t.operatingRegions, t.country].filter(Boolean).join(', ')}</p>
                    </div>
                    <StatusText label={vm.label} tone={vm.tone} />
                  </div>
                  <p className="text-slate-700">{t.contactPerson} · <span className="font-mono">{t.phone}</span></p>
                  <p className="font-mono text-slate-600">
                    {t.vehicleCount} trucks · {t.driverCount} drivers · {t.documentCount} doc(s)
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button size="sm" variant="secondary" onClick={() => openDocsModal(t)}>
                      <FileCheck size={13} /> Docs
                    </Button>
                    {isManagement && (
                      <Button
                        size="sm"
                        variant={t.verificationStatus === 'VERIFIED' ? 'secondary' : 'primary'}
                        onClick={() => {
                          setVerifyTrn(t);
                          setVStatus(t.verificationStatus === 'VERIFIED' ? 'SUSPENDED' : 'VERIFIED');
                          setVNotes(t.verificationNotes || '');
                        }}
                      >
                        {t.verificationStatus === 'VERIFIED' ? <ShieldAlert size={13} /> : <ShieldCheck size={13} />}
                        {t.verificationStatus === 'VERIFIED' ? 'Review' : 'Verify'}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Transporter Company</th>
                  <th className="px-4 py-3 font-medium">Contact &amp; Routes</th>
                  <th className="px-4 py-3 font-medium">Payment Account</th>
                  <th className="px-4 py-3 font-medium">Verification Status</th>
                  <th className="px-4 py-3 font-medium text-right">Resources / Rating</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transporters.map((t) => {
                  const vm = VERIFICATION_STATUS_META[t.verificationStatus] || { label: t.verificationStatus, tone: 'neutral' as const };
                  return (
                    <tr key={t.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-sm text-slate-900">{t.businessName}</p>
                        <p className="text-slate-500">{[t.operatingRegions, t.country].filter(Boolean).join(', ')}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <p>{t.contactPerson} · <span className="font-mono">{t.phone}</span></p>
                        <p className="text-slate-500 mt-0.5">{t.availableRoutes || 'General regional'}</p>
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-mono">
                        <p>{t.bankName ? `${t.bankName} (${t.bankAccountNo || '—'})` : 'Bank not set'}</p>
                        {t.mobileMoneyNumber && <p className="text-slate-500">MoMo: {t.mobileMoneyNumber}</p>}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText label={vm.label} tone={vm.tone} />
                        <p className="text-[11px] text-slate-500 mt-0.5">{t.documentCount} compliance doc(s)</p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-700">
                        <p>{t.vehicleCount} trucks · {t.driverCount} drivers</p>
                        <p className="font-semibold text-slate-900">{t.rating > 0 ? `${t.rating.toFixed(1)} / 5` : 'Unrated'}</p>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <Button size="sm" variant="secondary" onClick={() => openDocsModal(t)}>
                            <FileCheck size={13} /> Docs
                          </Button>
                          {isManagement && (
                            <Button
                              size="sm"
                              variant={t.verificationStatus === 'VERIFIED' ? 'secondary' : 'primary'}
                              onClick={() => {
                                setVerifyTrn(t);
                                setVStatus(t.verificationStatus === 'VERIFIED' ? 'SUSPENDED' : 'VERIFIED');
                                setVNotes(t.verificationNotes || '');
                              }}
                            >
                              {t.verificationStatus === 'VERIFIED' ? <ShieldAlert size={13} /> : <ShieldCheck size={13} />}
                              {t.verificationStatus === 'VERIFIED' ? 'Review' : 'Verify'}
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

      {/* TAB 3: AWARDED ASSIGNMENTS & DISPATCH */}
      {tab === 'assignments' && (
        <SectionCard title="Awarded Transport Contracts & Dispatch" subtitle="Assign transporter's vehicle & driver and score completed performance" noPadding>
          {assignments.length === 0 ? (
            <EmptyState
              title="No awarded transport contracts yet"
              description="Award an RFQ bid or dispatch a verified transporter to generate your first transport contract."
              action={
                canOperate ? (
                  <Button size="sm" variant="secondary" onClick={() => setTab('rfqs')}>
                    Go to RFQs
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <>
          <div className="md:hidden divide-y divide-slate-100">
            {assignments.map((a) => {
              const st = FINANCIAL_STATUS_META[a.status] || { label: a.status, tone: 'neutral' as const };
              return (
                <div key={a.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono font-bold text-[#0B1A2E]">{a.assignmentNumber}</p>
                      <p className="text-slate-600">{a.trackingNumber} · {a.originCity} → {a.destCity}</p>
                    </div>
                    <StatusText label={st.label} tone={st.tone} />
                  </div>
                  <p className="font-semibold text-slate-900">{a.transporterName}</p>
                  <p className="font-mono text-slate-700">
                    {a.vehicleReg ? `${a.vehicleReg} · ${a.driverName || '—'}` : 'Pending vehicle/driver'}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="font-mono font-semibold text-[#0B1A2E]">
                      {a.agreedAmount != null ? formatMoney(a.agreedAmount, a.currency) : '—'}
                    </span>
                    {canOperate && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setDispatchAsg(a);
                            setSelVehId(a.vehicleId || '');
                            setSelDrvId(a.driverId || '');
                          }}
                        >
                          <Truck size={13} /> Dispatch
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            setRateAsg(a);
                            setRatingVal(String(a.performanceRating || 5));
                          }}
                        >
                          <Star size={13} /> {a.performanceRating ? `${a.performanceRating}/5` : 'Rate'}
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3 font-medium">Contract / Shipment</th>
                  <th className="px-4 py-3 font-medium">Transporter Partner</th>
                  <th className="px-4 py-3 font-medium">Assigned Vehicle &amp; Driver</th>
                  <th className="px-4 py-3 font-medium text-right">Agreed Cost</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignments.map((a) => {
                  const st = FINANCIAL_STATUS_META[a.status] || { label: a.status, tone: 'neutral' as const };
                  return (
                    <tr key={a.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-slate-900">{a.assignmentNumber}</p>
                        <p className="text-slate-500">{a.trackingNumber} · {a.originCity} → {a.destCity}</p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{a.transporterName}</p>
                        <p className="text-[11px] text-slate-500">{a.awardMethod.replace(/_/g, ' ')}</p>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {a.vehicleReg ? `${a.vehicleReg} · ${a.driverName || '—'}` : <span className="text-amber-700">Pending vehicle/driver</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                        {a.agreedAmount != null ? formatMoney(a.agreedAmount, a.currency) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusText label={st.label} tone={st.tone} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canOperate && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setDispatchAsg(a);
                                setSelVehId(a.vehicleId || '');
                                setSelDrvId(a.driverId || '');
                              }}
                            >
                              <Truck size={13} /> Dispatch
                            </Button>
                          )}
                          {canOperate && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={() => {
                                setRateAsg(a);
                                setRatingVal(String(a.performanceRating || 5));
                              }}
                            >
                              <Star size={13} /> {a.performanceRating ? `${a.performanceRating}/5` : 'Rate'}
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

      {/* TAB 4: PARTNER-OWNED VEHICLES & DRIVERS */}
      {tab === 'resources' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <SectionCard
            title="Transporter-Owned Vehicles"
            subtitle="Vehicles belong strictly to independent partner transporters"
            action={
              canOperate && (
                <Button size="sm" variant="secondary" onClick={() => { setVTrnId(transporters[0]?.id || ''); setNewVehOpen(true); }}>
                  <Plus size={13} /> Add Vehicle
                </Button>
              )
            }
            noPadding
          >
            {vehicles.length === 0 ? (
              <EmptyState
                title="No partner vehicles registered"
                description={transporters.length === 0 ? 'Register a transporter partner first, then add their trucks and trailers.' : 'Add truck plates, capacity, and insurance expiry dates for dispatch.'}
                action={
                  canOperate && transporters.length > 0 ? (
                    <Button size="sm" onClick={() => { setVTrnId(transporters[0].id); setNewVehOpen(true); }}>
                      <Plus size={13} /> Add First Vehicle
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
            <div className="md:hidden divide-y divide-slate-100">
              {vehicles.map((v) => (
                <div key={v.id} className="p-4 space-y-1 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900">{v.registrationNo} ({v.type})</span>
                    <span className="text-slate-600">{v.transporterName}</span>
                  </div>
                  <p className="font-mono text-slate-500">Ins: {formatDate(v.insuranceExpiry)} · Fit: {formatDate(v.fitnessExpiry)}</p>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Reg No. &amp; Type</th>
                    <th className="px-4 py-2.5 font-medium">Owner Transporter</th>
                    <th className="px-4 py-2.5 font-medium">Compliance Expiry</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {vehicles.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-2.5">
                        <p className="font-mono font-semibold text-slate-900">{v.registrationNo}</p>
                        <p className="text-slate-500">{v.type} {v.capacityTonnes ? `· ${v.capacityTonnes}t` : ''}</p>
                      </td>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{v.transporterName}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">
                        Ins: {formatDate(v.insuranceExpiry)} · Fit: {formatDate(v.fitnessExpiry)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
              </>
            )}
          </SectionCard>

          <SectionCard
            title="Transporter-Employed Drivers"
            subtitle="Drivers employed by contracted transporters for assigned legs"
            action={
              canOperate && (
                <Button size="sm" variant="secondary" onClick={() => { setDTrnId(transporters[0]?.id || ''); setNewDrvOpen(true); }}>
                  <Users size={13} /> Add Driver
                </Button>
              )
            }
            noPadding
          >
            {drivers.length === 0 ? (
              <EmptyState
                title="No partner drivers registered"
                description={transporters.length === 0 ? 'Register a transporter partner first, then add their drivers.' : 'Add driver contacts and licence details to enable mobile POD dispatch.'}
                action={
                  canOperate && transporters.length > 0 ? (
                    <Button size="sm" onClick={() => { setDTrnId(transporters[0].id); setNewDrvOpen(true); }}>
                      <Users size={13} /> Add First Driver
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
            <div className="md:hidden divide-y divide-slate-100">
              {drivers.map((d) => (
                <div key={d.id} className="p-4 space-y-1 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold text-slate-900">{d.name}</span>
                    <span className="text-slate-600">{d.transporterName}</span>
                  </div>
                  <p className="font-mono text-slate-500">{d.licenseNo} · {d.phone}</p>
                </div>
              ))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Driver Name</th>
                    <th className="px-4 py-2.5 font-medium">Employer Transporter</th>
                    <th className="px-4 py-2.5 font-medium">Licence / Phone</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {drivers.map((d) => (
                    <tr key={d.id}>
                      <td className="px-4 py-2.5 font-semibold text-slate-900">{d.name}</td>
                      <td className="px-4 py-2.5 text-slate-700">{d.transporterName}</td>
                      <td className="px-4 py-2.5 font-mono text-slate-600">
                        {d.licenseNo} · {d.phone}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
              </>
            )}
          </SectionCard>
        </div>
      )}

      {/* Register Transporter Modal */}
      <Modal open={newTrnOpen} onClose={() => setNewTrnOpen(false)} title="Register Independent Transporter Partner">
        <form onSubmit={handleCreateTransporter} className="space-y-4">
          <FormField label="Transporter Business Name" required>
            <input className="bcl-input" value={tName} onChange={(e) => setTName(e.target.value)} required />
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Primary Contact Person" required>
              <input className="bcl-input" value={tContact} onChange={(e) => setTContact(e.target.value)} required />
            </FormField>
            <FormField label="Phone Number" required>
              <input className="bcl-input font-mono" value={tPhone} onChange={(e) => setTPhone(e.target.value)} required />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <FormField label="Email">
              <input type="email" className="bcl-input" value={tEmail} onChange={(e) => setTEmail(e.target.value)} />
            </FormField>
            <FormField label="Operating Regions / City">
              <input className="bcl-input" value={tCity} onChange={(e) => setTCity(e.target.value)} />
            </FormField>
            <FormField label="Country">
              <input className="bcl-input" value={tCountry} onChange={(e) => setTCountry(e.target.value)} />
            </FormField>
          </div>
          <FormField label="Covered Routes / Corridors">
            <input className="bcl-input" value={tRoutes} onChange={(e) => setTRoutes(e.target.value)} />
          </FormField>
          <div className="grid sm:grid-cols-3 gap-3">
            <FormField label="Bank Name">
              <input className="bcl-input" value={tBank} onChange={(e) => setTBank(e.target.value)} />
            </FormField>
            <FormField label="Bank Account No.">
              <input className="bcl-input font-mono" value={tAcc} onChange={(e) => setTAcc(e.target.value)} />
            </FormField>
            <FormField label="Mobile Money No.">
              <input className="bcl-input font-mono" value={tMomo} onChange={(e) => setTMomo(e.target.value)} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setNewTrnOpen(false)}>Cancel</Button>
            <Button type="submit">Register (Pending Verification)</Button>
          </div>
        </form>
      </Modal>

      {/* Transporter Compliance Docs Modal */}
      <Modal
        open={Boolean(docsModalTrn)}
        onClose={() => setDocsModalTrn(null)}
        title={`Compliance Documents · ${docsModalTrn?.businessName || ''}`}
        subtitle="Business registration, Goods-in-Transit insurance, and operating permits"
      >
        <div className="space-y-5">
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
            {trnDocs.length === 0 ? (
              <p className="p-4 text-xs text-slate-500 text-center">No compliance documents uploaded yet.</p>
            ) : (
              trnDocs.map((doc) => {
                const docMeta = VERIFICATION_STATUS_META[doc.verificationStatus] || {
                  label: doc.verificationStatus || 'SUBMITTED',
                  tone: 'warning' as const,
                };
                return (
                  <div key={doc.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{doc.title}</p>
                      <p className="text-slate-500">
                        {TRANSPORTER_DOC_LABELS[doc.docType] || doc.docType}
                        {doc.documentNumber ? ` · Ref ${doc.documentNumber}` : ''}
                        {doc.expiryDate ? ` · Expires ${formatDate(doc.expiryDate)}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusText label={docMeta.label} tone={docMeta.tone} />
                      {docsModalTrn && (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            try {
                              const { url } = await api.fetchAuthorizedBlobUrl(
                                `/transporters/${docsModalTrn.id}/documents/${doc.id}/file`
                              );
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = doc.originalName || `${doc.title}.pdf`;
                              document.body.appendChild(a);
                              a.click();
                              document.body.removeChild(a);
                              URL.revokeObjectURL(url);
                            } catch (err) {
                              setError(err instanceof ApiError ? err.message : 'Unable to download compliance document.');
                            }
                          }}
                        >
                          <Download size={12} /> View
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form onSubmit={handleUploadTrnDoc} className="space-y-3 pt-3 border-t border-slate-200">
            <p className="text-xs font-semibold text-slate-900">Upload New Compliance Document</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <FormField label="Document Type">
                <select className="bcl-input text-xs" value={tdType} onChange={(e) => setTdType(e.target.value)}>
                  {Object.entries(TRANSPORTER_DOC_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </FormField>
              <FormField label="Expiry Date">
                <input type="date" className="bcl-input text-xs font-mono" value={tdExpiry} onChange={(e) => setTdExpiry(e.target.value)} />
              </FormField>
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <FormField label="Title" required>
                <input className="bcl-input text-xs" value={tdTitle} onChange={(e) => setTdTitle(e.target.value)} placeholder="e.g. GIT Insurance 2026" required />
              </FormField>
              <FormField label="Reference No.">
                <input className="bcl-input text-xs font-mono" value={tdRef} onChange={(e) => setTdRef(e.target.value)} />
              </FormField>
            </div>
            <input type="file" accept=".pdf,image/jpeg,image/png,image/webp" onChange={(e) => setTdFile(e.target.files?.[0] || null)} required className="text-xs" />
            <div className="flex justify-end">
              <Button size="sm" type="submit"><Upload size={13} /> Upload Document</Button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Management Verification Modal */}
      <Modal
        open={Boolean(verifyTrn)}
        onClose={() => setVerifyTrn(null)}
        title={`Compliance Verification Gate · ${verifyTrn?.businessName || ''}`}
      >
        <form onSubmit={handleVerifyTransporter} className="space-y-4">
          <FormField label="Verification Decision" required>
            <select className="bcl-input" value={vStatus} onChange={(e) => setVStatus(e.target.value as 'VERIFIED' | 'SUSPENDED' | 'REJECTED')}>
              <option value="VERIFIED">VERIFIED (Approved for RFQs &amp; Cargo Assignment)</option>
              <option value="SUSPENDED">SUSPENDED (Block New Assignments)</option>
              <option value="REJECTED">REJECTED</option>
            </select>
          </FormField>
          <FormField label="Compliance Review Notes">
            <textarea
              className="bcl-input min-h-[80px]"
              value={vNotes}
              onChange={(e) => setVNotes(e.target.value)}
              placeholder="Confirmed business registration, active GIT insurance policy, and COMESA/operating permits..."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setVerifyTrn(null)}>Cancel</Button>
            <Button type="submit"><CheckCircle2 size={14} /> Save Verification Status</Button>
          </div>
        </form>
      </Modal>

      {/* Publish RFQ Modal */}
      <Modal open={newRfqOpen} onClose={() => setNewRfqOpen(false)} title="Publish Transport RFQ to Verified Transporters" wide>
        <form onSubmit={handleCreateRfq} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="RFQ Title" required>
              <input className="bcl-input" value={rfqTitle} onChange={(e) => setRfqTitle(e.target.value)} placeholder="e.g. Mombasa Port to Kampala 40ft Flatbed" required />
            </FormField>
            <FormField label="Linked Shipment (Optional)">
              <select
                className="bcl-input"
                value={rfqShipmentId}
                onChange={(e) => {
                  setRfqShipmentId(e.target.value);
                  const sh = shipments.find((x) => x.id === e.target.value);
                  if (sh) {
                    setRfqOrigin(sh.originCity);
                    setRfqDest(sh.destCity);
                  }
                }}
              >
                <option value="">Standalone RFQ</option>
                {shipments.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.trackingNumber} — {s.originCity} → {s.destCity} ({s.customerName})
                  </option>
                ))}
              </select>
            </FormField>
          </div>
          <div className="grid sm:grid-cols-4 gap-3">
            <FormField label="Origin Location" required>
              <input className="bcl-input" value={rfqOrigin} onChange={(e) => setRfqOrigin(e.target.value)} required />
            </FormField>
            <FormField label="Origin Country">
              <input className="bcl-input" value={rfqOriginCountry} onChange={(e) => setRfqOriginCountry(e.target.value)} />
            </FormField>
            <FormField label="Destination Location" required>
              <input className="bcl-input" value={rfqDest} onChange={(e) => setRfqDest(e.target.value)} required />
            </FormField>
            <FormField label="Destination Country">
              <input className="bcl-input" value={rfqDestCountry} onChange={(e) => setRfqDestCountry(e.target.value)} />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-4 gap-3">
            <FormField label="Mode">
              <select className="bcl-input" value={rfqMode} onChange={(e) => setRfqMode(e.target.value)}>
                {SHIPMENT_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </FormField>
            <FormField label="Vehicle Type">
              <select className="bcl-input" value={rfqVehicleType} onChange={(e) => setRfqVehicleType(e.target.value)}>
                {VEHICLE_TYPES.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </FormField>
            <FormField label="Pickup Date" required>
              <input type="date" className="bcl-input font-mono" value={rfqPickup} onChange={(e) => setRfqPickup(e.target.value)} required />
            </FormField>
            <FormField label="Target Budget (UGX)">
              <input type="number" className="bcl-input font-mono" value={rfqBudget} onChange={(e) => setRfqBudget(e.target.value)} />
            </FormField>
          </div>
          <div>
            <p className="text-xs font-medium text-slate-700 mb-2">
              Invite Verified Transporters <span className="text-red-600">*</span> (unverified partners are automatically excluded)
            </p>
            <div className="grid sm:grid-cols-2 gap-2">
              {verifiedTransporters.map((t) => {
                const checked = rfqInvited.includes(t.id);
                return (
                  <label key={t.id} className="flex items-center gap-2.5 p-2.5 rounded border border-slate-200 text-xs cursor-pointer hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setRfqInvited(checked ? rfqInvited.filter((id) => id !== t.id) : [...rfqInvited, t.id])
                      }
                    />
                    <div>
                      <p className="font-semibold text-slate-900">{t.businessName}</p>
                      <p className="text-[11px] text-slate-500">Rating {t.rating.toFixed(1)}/5 · {t.availableRoutes || t.operatingRegions || t.country}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setNewRfqOpen(false)}>Cancel</Button>
            <Button type="submit" disabled={rfqInvited.length === 0}>Publish RFQ</Button>
          </div>
        </form>
      </Modal>

      {/* Record Competing Bid Modal */}
      <Modal open={Boolean(bidRfq)} onClose={() => setBidRfq(null)} title={`Record Transporter Bid · ${bidRfq?.rfqNumber || ''}`}>
        <form onSubmit={handleSubmitBid} className="space-y-4">
          <FormField label="Verified Transporter" required>
            <select className="bcl-input" value={bidTransporterId} onChange={(e) => setBidTransporterId(e.target.value)} required>
              <option value="">Select verified transporter...</option>
              {verifiedTransporters.map((t) => (
                <option key={t.id} value={t.id}>{t.businessName}</option>
              ))}
            </select>
          </FormField>
          <div className="grid sm:grid-cols-3 gap-3">
            <FormField label="Quoted Amount" required>
              <input type="number" step="0.01" className="bcl-input font-mono" value={bidAmount} onChange={(e) => setBidAmount(e.target.value)} required />
            </FormField>
            <FormField label="Currency">
              <select className="bcl-input" value={bidCurrency} onChange={(e) => setBidCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="FX Rate to UGX">
              <input type="number" step="0.01" className="bcl-input font-mono" disabled={bidCurrency === 'UGX'} value={bidCurrency === 'UGX' ? '1' : bidFx} onChange={(e) => setBidFx(e.target.value)} />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Estimated Transit Days">
              <input type="number" className="bcl-input font-mono" value={bidDays} onChange={(e) => setBidDays(e.target.value)} />
            </FormField>
            <FormField label="Proposed Vehicle Type">
              <input className="bcl-input" value={bidVehicle} onChange={(e) => setBidVehicle(e.target.value)} />
            </FormField>
          </div>
          <FormField label="Bid Terms & Notes">
            <textarea className="bcl-input min-h-[70px]" value={bidNotes} onChange={(e) => setBidNotes(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setBidRfq(null)}>Cancel</Button>
            <Button type="submit">Save Quotation</Button>
          </div>
        </form>
      </Modal>

      {/* Management Approval & Award Rationale Modal */}
      <Modal
        open={Boolean(approveTarget)}
        onClose={() => setApproveTarget(null)}
        title="Management Transporter Approval & Award"
        subtitle={approveTarget ? `${approveTarget.bid.transporterName} · ${formatMoney(approveTarget.bid.quotedAmount, approveTarget.bid.currency)}` : ''}
      >
        <form onSubmit={handleApproveAward} className="space-y-4">
          <p className="text-xs text-slate-600">
            Bainz Cargo &amp; Logistics requires documented management approval rationale evaluating reliability, insurance
            compliance, route experience, and price balance (never automated lowest-bid award).
          </p>
          <FormField label="Management Approval Rationale" required>
            <textarea
              className="bcl-input min-h-[90px]"
              value={approvalRationale}
              onChange={(e) => setApprovalRationale(e.target.value)}
              placeholder="e.g. Verified GIT insurance, 95% on-time record on Mombasa-Kampala corridor, and competitive transit schedule."
              required
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setApproveTarget(null)}>Cancel</Button>
            <Button type="submit"><Award size={14} /> Approve &amp; Award Contract</Button>
          </div>
        </form>
      </Modal>

      {/* Dispatch Vehicle & Driver Modal */}
      <Modal open={Boolean(dispatchAsg)} onClose={() => setDispatchAsg(null)} title={`Assign Partner Vehicle & Driver · ${dispatchAsg?.assignmentNumber || ''}`}>
        <form onSubmit={handleDispatchSubmit} className="space-y-4">
          <FormField label="Transporter Vehicle" required>
            <select className="bcl-input" value={selVehId} onChange={(e) => setSelVehId(e.target.value)} required>
              <option value="">Select vehicle belonging to {dispatchAsg?.transporterName}...</option>
              {vehicles
                .filter((v) => v.transporterId === dispatchAsg?.transporterId)
                .map((v) => (
                  <option key={v.id} value={v.id}>{v.registrationNo} ({v.type})</option>
                ))}
            </select>
          </FormField>
          <FormField label="Transporter Driver" required>
            <select className="bcl-input" value={selDrvId} onChange={(e) => setSelDrvId(e.target.value)} required>
              <option value="">Select driver employed by {dispatchAsg?.transporterName}...</option>
              {drivers
                .filter((d) => d.transporterId === dispatchAsg?.transporterId)
                .map((d) => (
                  <option key={d.id} value={d.id}>{d.name} ({d.phone})</option>
                ))}
            </select>
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDispatchAsg(null)}>Cancel</Button>
            <Button type="submit">Confirm Dispatch</Button>
          </div>
        </form>
      </Modal>

      {/* Rate Transporter Performance Modal */}
      <Modal open={Boolean(rateAsg)} onClose={() => setRateAsg(null)} title={`Rate Transporter Performance · ${rateAsg?.transporterName || ''}`}>
        <form onSubmit={handleRateSubmit} className="space-y-4">
          <FormField label="Performance Score (1 to 5)" required>
            <select className="bcl-input" value={ratingVal} onChange={(e) => setRatingVal(e.target.value)}>
              <option value="5">5 — Excellent</option>
              <option value="4">4 — Reliable</option>
              <option value="3">3 — Satisfactory</option>
              <option value="2">2 — Below Standard</option>
              <option value="1">1 — Poor</option>
            </select>
          </FormField>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={ratingOnTime} onChange={(e) => setRatingOnTime(e.target.checked)} />
            Delivered within agreed schedule (counts toward on-time KPI)
          </label>
          <FormField label="Performance Review Notes">
            <textarea className="bcl-input min-h-[70px]" value={ratingNotes} onChange={(e) => setRatingNotes(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRateAsg(null)}>Cancel</Button>
            <Button type="submit">Save Scorecard Rating</Button>
          </div>
        </form>
      </Modal>

      {/* Add Partner Vehicle Modal */}
      <Modal open={newVehOpen} onClose={() => setNewVehOpen(false)} title="Register Partner-Owned Vehicle">
        <form onSubmit={handleCreateVehicle} className="space-y-4">
          <FormField label="Owner Transporter" required>
            <select className="bcl-input" value={vTrnId} onChange={(e) => setVTrnId(e.target.value)} required>
              {transporters.map((t) => <option key={t.id} value={t.id}>{t.businessName}</option>)}
            </select>
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Registration Number" required>
              <input className="bcl-input font-mono uppercase" value={vReg} onChange={(e) => setVReg(e.target.value)} placeholder="e.g. UBM 410K" required />
            </FormField>
            <FormField label="Vehicle Type">
              <select className="bcl-input" value={vType} onChange={(e) => setVType(e.target.value)}>
                {VEHICLE_TYPES.map((vt) => <option key={vt} value={vt}>{vt}</option>)}
              </select>
            </FormField>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <FormField label="Make">
              <input className="bcl-input" value={vMake} onChange={(e) => setVMake(e.target.value)} placeholder="Mercedes / Scania" />
            </FormField>
            <FormField label="Capacity (Tonnes)">
              <input type="number" className="bcl-input font-mono" value={vCap} onChange={(e) => setVCap(e.target.value)} />
            </FormField>
            <FormField label="Insurance Expiry">
              <input type="date" className="bcl-input font-mono" value={vInsExp} onChange={(e) => setVInsExp(e.target.value)} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewVehOpen(false)}>Cancel</Button>
            <Button type="submit">Register Vehicle</Button>
          </div>
        </form>
      </Modal>

      {/* Add Partner Driver Modal */}
      <Modal open={newDrvOpen} onClose={() => setNewDrvOpen(false)} title="Register Partner-Employed Driver">
        <form onSubmit={handleCreateDriver} className="space-y-4">
          <FormField label="Employer Transporter" required>
            <select className="bcl-input" value={dTrnId} onChange={(e) => setDTrnId(e.target.value)} required>
              {transporters.map((t) => <option key={t.id} value={t.id}>{t.businessName}</option>)}
            </select>
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Driver Full Name" required>
              <input className="bcl-input" value={dName} onChange={(e) => setDName(e.target.value)} required />
            </FormField>
            <FormField label="Phone (+256)" required>
              <input className="bcl-input font-mono" value={dPhone} onChange={(e) => setDPhone(e.target.value)} required />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Driving Licence No." required>
              <input className="bcl-input font-mono" value={dLic} onChange={(e) => setDLic(e.target.value)} required />
            </FormField>
            <FormField label="Licence Expiry">
              <input type="date" className="bcl-input font-mono" value={dLicExp} onChange={(e) => setDLicExp(e.target.value)} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewDrvOpen(false)}>Cancel</Button>
            <Button type="submit">Register Driver</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
