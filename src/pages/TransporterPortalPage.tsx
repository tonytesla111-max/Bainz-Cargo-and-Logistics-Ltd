import { CheckCircle2, Download, FileText, MapPinned, Plus, Receipt, ShieldCheck, Truck, Upload, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CorridorMap, type MapShipmentPoint } from '../components/CorridorMap';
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
import {
  CURRENCIES,
  FINANCIAL_STATUS_META,
  formatDate,
  formatMoney,
  todayIsoDate,
  TRANSPORTER_DOC_LABELS,
  VEHICLE_TYPES,
  VERIFICATION_STATUS_META,
} from '../lib/format';

interface PartnerRfq {
  id: string;
  rfqNumber: string;
  title: string;
  originLocation: string;
  destLocation: string;
  vehicleType: string;
  cargoSummary?: string | null;
  pickupDate: string;
  status: string;
  bids: Array<{ id: string; quotedAmount: number; currency: string; status: string }>;
}

interface PartnerAssignment {
  id: string;
  assignmentNumber: string;
  shipmentId: string;
  trackingNumber: string;
  originCity: string;
  destCity: string;
  vehicleId?: string | null;
  vehicleReg?: string | null;
  driverId?: string | null;
  driverName?: string | null;
  agreedAmount: number;
  currency: string;
  status: string;
}

interface PartnerVehicle {
  id: string;
  registrationNo: string;
  type: string;
  capacityTonnes?: number | null;
  insuranceExpiry?: string | null;
}

interface PartnerDriver {
  id: string;
  name: string;
  phone: string;
  licenseNo: string;
}

interface PartnerInvoice {
  id: string;
  supplierInvoiceNo: string;
  trackingNumber: string;
  amount: number;
  paidAmount: number;
  balanceDue: number;
  currency: string;
  status: string;
  invoiceDate: string;
}

interface ComplianceDoc {
  id: string;
  docType: string;
  title: string;
  originalName?: string;
  expiryDate?: string | null;
  verificationStatus: string;
  createdAt: string;
}

export function TransporterPortalPage() {
  const { user, branding } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<'rfqs' | 'assignments' | 'resources' | 'billing'>('rfqs');
  const [rfqs, setRfqs] = useState<PartnerRfq[]>([]);
  const [assignments, setAssignments] = useState<PartnerAssignment[]>([]);
  const [liveMapPoints, setLiveMapPoints] = useState<MapShipmentPoint[]>([]);
  const [vehicles, setVehicles] = useState<PartnerVehicle[]>([]);
  const [drivers, setDrivers] = useState<PartnerDriver[]>([]);
  const [invoices, setInvoices] = useState<PartnerInvoice[]>([]);
  const [complianceDocs, setComplianceDocs] = useState<ComplianceDoc[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modals
  const [quoteRfq, setQuoteRfq] = useState<PartnerRfq | null>(null);
  const [dispatchAsg, setDispatchAsg] = useState<PartnerAssignment | null>(null);
  const [vehModal, setVehModal] = useState(false);
  const [drvModal, setDrvModal] = useState(false);
  const [billModal, setBillModal] = useState(false);
  const [docModal, setDocModal] = useState(false);

  // Bid form
  const [bidAmount, setBidAmount] = useState('');
  const [bidCurr, setBidCurr] = useState('UGX');
  const [bidFx, setBidFx] = useState('1');
  const [bidDays, setBidDays] = useState('3');
  const [bidNotes, setBidNotes] = useState('');

  // Dispatch form
  const [selVeh, setSelVeh] = useState('');
  const [selDrv, setSelDrv] = useState('');

  // Vehicle & Driver forms
  const [vReg, setVReg] = useState('');
  const [vType, setVType] = useState('TRAILER');
  const [vCap, setVCap] = useState('30');
  const [vIns, setVIns] = useState('');
  const [dName, setDName] = useState('');
  const [dPhone, setDPhone] = useState('+256');
  const [dLic, setDLic] = useState('');

  // Supplier Invoice form
  const [invNo, setInvNo] = useState('');
  const [invAsgId, setInvAsgId] = useState('');
  const [invAmount, setInvAmount] = useState('');
  const [invDate, setInvDate] = useState(todayIsoDate());

  // Compliance doc form
  const [docType, setDocType] = useState('GOODS_IN_TRANSIT_INSURANCE');
  const [docTitle, setDocTitle] = useState('');
  const [docExpiry, setDocExpiry] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);

  const refreshPartnerMap = useCallback(async () => {
    try {
      const res = await api.get<{ data: MapShipmentPoint[] }>('/shipments/role-map');
      setLiveMapPoints(res.data || []);
    } catch {
      // Keep the assigned route overview if the live map feed is temporarily unavailable.
    }
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const requests: [
        Promise<{ data: PartnerRfq[] }>,
        Promise<{ data: PartnerAssignment[] }>,
        Promise<{ data: PartnerVehicle[] }>,
        Promise<{ data: PartnerDriver[] }>,
        Promise<{ data: PartnerInvoice[] }>,
        Promise<{ data: ComplianceDoc[] }> | null,
      ] = [
        api.get<{ data: PartnerRfq[] }>('/procurement/rfqs'),
        api.get<{ data: PartnerAssignment[] }>('/procurement/assignments'),
        api.get<{ data: PartnerVehicle[] }>('/vehicles'),
        api.get<{ data: PartnerDriver[] }>('/drivers'),
        api.get<{ data: PartnerInvoice[] }>('/finance/transporter-invoices'),
        user?.transporterId ? api.get<{ data: ComplianceDoc[] }>(`/transporters/${user.transporterId}/documents`) : null,
      ];

      const [rRes, aRes, vRes, dRes, iRes, docRes] = await Promise.all([
        requests[0],
        requests[1],
        requests[2],
        requests[3],
        requests[4],
        requests[5] || Promise.resolve({ data: [] }),
      ]);
      setRfqs(rRes.data || []);
      setAssignments(aRes.data || []);
      setVehicles(vRes.data || []);
      setDrivers(dRes.data || []);
      setInvoices(iRes.data || []);
      setComplianceDocs(docRes.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load transporter workspace.');
    }
    void refreshPartnerMap();
  }, [user?.transporterId, refreshPartnerMap]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (tab !== 'assignments') return;
    void refreshPartnerMap();
    const refresh = window.setInterval(() => void refreshPartnerMap(), 15000);
    return () => window.clearInterval(refresh);
  }, [tab, refreshPartnerMap]);

  const handleSubmitBid = async (e: FormEvent) => {
    e.preventDefault();
    if (!quoteRfq) return;
    setError(null);
    try {
      await api.post(`/procurement/rfqs/${quoteRfq.id}/bids`, {
        quotedAmount: Number(bidAmount),
        currency: bidCurr,
        exchangeRate: bidCurr === 'UGX' ? 1 : Number(bidFx) || 1,
        estimatedTransitDays: Number(bidDays) || null,
        notes: bidNotes || null,
      });
      setQuoteRfq(null);
      setBidAmount('');
      setBidNotes('');
      setSuccess('Quotation submitted to Bainz Procurement.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit quotation.');
    }
  };

  const handleDispatch = async (e: FormEvent) => {
    e.preventDefault();
    if (!dispatchAsg) return;
    setError(null);
    try {
      await api.patch(`/procurement/assignments/${dispatchAsg.id}/dispatch`, {
        vehicleId: selVeh,
        driverId: selDrv,
      });
      setDispatchAsg(null);
      setSuccess('Vehicle & driver assigned. Driver can now open the Driver Portal.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to dispatch vehicle/driver.');
    }
  };

  const handleAddVehicle = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const cap = Number(vCap);
      await api.post('/vehicles', {
        registrationNo: vReg.trim().toUpperCase(),
        type: vType,
        capacityTonnes: Number.isFinite(cap) && cap > 0 ? cap : 30,
        insuranceExpiry: vIns || null,
      });
      setVehModal(false);
      setVReg('');
      setSuccess('Vehicle added to your partner registry.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to register vehicle.');
    }
  };

  const handleAddDriver = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/drivers', { name: dName, phone: dPhone, licenseNo: dLic });
      setDrvModal(false);
      setDName('');
      setDLic('');
      setSuccess('Driver registered.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to register driver.');
    }
  };

  const handleSubmitBill = async (e: FormEvent) => {
    e.preventDefault();
    const asg = assignments.find((a) => a.id === invAsgId);
    if (!asg) return;
    setError(null);
    try {
      await api.post('/finance/transporter-invoices', {
        supplierInvoiceNo: invNo,
        shipmentId: asg.shipmentId,
        assignmentId: asg.id,
        amount: Number(invAmount),
        currency: asg.currency || 'UGX',
        exchangeRate: 1,
        invoiceDate: invDate,
      });
      setBillModal(false);
      setInvNo('');
      setTab('billing');
      setSuccess('Supplier invoice submitted to Bainz Finance for approval.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to submit supplier invoice.');
    }
  };

  const handleUploadDoc = async (e: FormEvent) => {
    e.preventDefault();
    if (!user?.transporterId || !docFile) return;
    setError(null);
    const fd = new FormData();
    fd.append('file', docFile);
    fd.append('docType', docType);
    fd.append('title', docTitle);
    if (docExpiry) fd.append('expiryDate', docExpiry);
    try {
      await api.upload(`/transporters/${user.transporterId}/documents`, fd);
      setDocModal(false);
      setDocTitle('');
      setDocFile(null);
      setSuccess('Compliance document uploaded for Bainz Management verification.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed.');
    }
  };

  const isVerified = user?.transporterVerificationStatus === 'VERIFIED';
  const rfqsNeedingQuote = rfqs.filter((r) => ['OPEN', 'QUOTED'].includes(r.status) && r.bids.length === 0).length;
  const tripsNeedingDispatch = assignments.filter((a) => !a.vehicleId || !a.driverId).length;
  const dispatchedPct =
    assignments.length > 0
      ? Math.round(((assignments.length - tripsNeedingDispatch) / assignments.length) * 100)
      : 100;

  const mapPoints = liveMapPoints.length ? liveMapPoints : assignments.map((a) => ({
    id: a.id,
    trackingNumber: a.trackingNumber,
    originCity: a.originCity,
    destCity: a.destCity,
    status: a.status,
  }));

  const dockItems = [
    { id: 'rfqs', label: 'RFQs', icon: FileText },
    { id: 'assignments', label: 'Trips', icon: Truck },
    { id: 'resources', label: 'Fleet', icon: Users },
    { id: 'billing', label: 'Invoices', icon: Receipt },
  ] as const;

  const greetingName = getGreetingName(user?.transporterName || user?.name, 'Transport Partner');
  const initials =
    greetingName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'TP';

  return (
    <>
      <PortalShell
        companyName={branding.companyName}
        logoUrl={branding.logoUrl}
        portalLabel="Transporter Portal"
        userName={greetingName}
        items={dockItems}
        activeId={tab}
        onSelect={(id) => setTab(id as typeof tab)}
        primaryAction={
          isVerified
            ? { label: 'Add Truck', icon: Plus, onClick: () => setVehModal(true) }
            : { label: 'Verify Doc', icon: Upload, onClick: () => setDocModal(true) }
        }
        workspaceSwitcher={<WorkspaceSwitcher variant="light" />}
      >
        <div className="space-y-4 sm:space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="dashboard-greeting overflow-visible py-2 font-display text-3xl sm:text-4xl font-bold text-[#0B1A2E] tracking-[-0.03em] leading-[1.5]">
                <span className="block pb-1">{getTimeGreeting()},</span>
                <span className="block break-words pb-1">{greetingName}</span>
              </h1>
              <p className="mt-1.5 text-xs font-medium text-slate-500">
                {isVerified
                  ? `Verified partner · ${complianceDocs.length} compliance doc(s)`
                  : 'Upload Goods-in-Transit Insurance & Tax Clearance to unlock bidding'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0 pt-1">
              <Button variant="secondary" size="sm" onClick={() => setDocModal(true)}>
                <Upload size={13} /> Compliance Doc
              </Button>
              <Link
                to="/profile"
                title="View Transporter Account"
                aria-label="View Transporter Account"
                className="w-10 h-10 rounded-full bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E] font-display font-bold text-xs flex items-center justify-center shrink-0 transition-colors"
              >
                {initials}
              </Link>
            </div>
          </div>

          <ActionBannerCard
            title={isVerified ? 'Quote Open RFQs' : 'Complete Verification'}
            subtitle={
              isVerified
                ? `${rfqsNeedingQuote} invited lane(s) awaiting bid`
                : 'Submit GIT insurance & tax docs'
            }
            onClick={() => (isVerified ? setTab('rfqs') : setDocModal(true))}
            icon={isVerified ? FileText : ShieldCheck}
          />

          <div className="grid grid-cols-2 gap-3">
            <KpiMetric
              label="Open RFQs"
              value={rfqsNeedingQuote}
              subtext={`${rfqs.length} invited · ${tripsNeedingDispatch} to dispatch`}
              icon={FileText}
              surface="dark"
            />
            <KpiMetric
              label="Dispatch Readiness"
              value={`${dispatchedPct}%`}
              subtext={`${vehicles.length} trucks · ${drivers.length} drivers`}
              icon={Truck}
              tone="success"
              surface="soft"
            />
          </div>

          {(assignments.length > 0 || liveMapPoints.length > 0) && (
            <SectionCard
              title="Assigned Transport Corridors"
              subtitle="Live GPS and checkpoint overview for your assigned shipments"
              icon={MapPinned}
            >
              <CorridorMap
                points={mapPoints}
                height={280}
                mobileHeight={210}
                gestureHandling="greedy"
                onSelectPoint={(p) => navigate(`/shipments/${p.id}`)}
              />
            </SectionCard>
          )}

          <TabBar
            activeId={tab}
            onChange={setTab}
            tabs={[
              { id: 'rfqs', label: 'RFQs', icon: FileText, count: rfqs.length },
              { id: 'assignments', label: 'Trips', icon: Truck, count: assignments.length },
              { id: 'resources', label: 'Fleet & Docs', icon: Users, count: vehicles.length + drivers.length },
              { id: 'billing', label: 'Invoices', icon: Receipt, count: invoices.length },
            ]}
          />

          <AlertBanner type="error" message={error} onClose={() => setError(null)} />
          <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

        {tab === 'rfqs' && (
          <SectionCard title="Transport RFQs Invited to Your Company" noPadding>
            {rfqs.length === 0 ? (
              <EmptyState
                title="No active RFQ invitations"
                description={
                  isVerified
                    ? 'Once Bainz Operations invites your company to quote on a lane, RFQs appear here.'
                    : 'Upload your compliance documents above so Management can verify your account for RFQ invitations.'
                }
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {rfqs.map((r) => {
                  const st = FINANCIAL_STATUS_META[r.status] || { label: r.status, tone: 'neutral' as const };
                  return (
                    <div key={r.id} className="p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div className="space-y-1">
                        <p className="font-mono font-bold text-[#0B1A2E]">
                          {r.rfqNumber} · {r.title}
                        </p>
                        <p className="text-slate-600">
                          {r.originLocation} → {r.destLocation} · {r.vehicleType} · Pickup {formatDate(r.pickupDate)}
                        </p>
                        {r.cargoSummary && <p className="text-slate-500">{r.cargoSummary}</p>}
                        {r.bids.length > 0 && (
                          <p className="text-emerald-700 font-mono font-medium">
                            Your submitted quote: {formatMoney(r.bids[0].quotedAmount, r.bids[0].currency)} ({r.bids[0].status})
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <StatusText label={st.label} tone={st.tone} />
                        {['OPEN', 'QUOTED'].includes(r.status) && (
                          <Button size="sm" variant="accent" onClick={() => setQuoteRfq(r)}>
                            {r.bids.length > 0 ? 'Update Quote' : 'Submit Quote'}
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'assignments' && (
          <SectionCard
            title="Awarded Transport Assignments"
            subtitle="Assign your registered vehicle and driver for each awarded contract, then submit your supplier invoice"
            noPadding
          >
            {assignments.length === 0 ? (
              <EmptyState title="No awarded assignments yet" description="Approved transport awards appear here for vehicle & driver dispatch." />
            ) : (
              <div className="divide-y divide-slate-100">
                {assignments.map((a) => {
                  const st = FINANCIAL_STATUS_META[a.status] || { label: a.status, tone: 'neutral' as const };
                  const dispatched = Boolean(a.vehicleReg && a.driverName);
                  return (
                    <div key={a.id} className="p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
                      <div className="space-y-1">
                        <p className="font-mono font-bold text-[#0B1A2E]">
                          {a.assignmentNumber} · {a.trackingNumber}
                        </p>
                        <p className="text-slate-700">
                          {a.originCity} → {a.destCity} · Agreed Rate:{' '}
                          <strong className="font-mono">{formatMoney(a.agreedAmount, a.currency)}</strong>
                        </p>
                        <p className={`font-mono ${dispatched ? 'text-emerald-700' : 'text-amber-700 font-medium'}`}>
                          {dispatched ? `Dispatched: ${a.vehicleReg} · Driver: ${a.driverName}` : 'Action needed: Assign vehicle & driver'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <StatusText label={st.label} tone={st.tone} />
                        <Button
                          size="sm"
                          variant={dispatched ? 'secondary' : 'accent'}
                          onClick={() => {
                            setDispatchAsg(a);
                            setSelVeh(a.vehicleId || vehicles[0]?.id || '');
                            setSelDrv(a.driverId || drivers[0]?.id || '');
                          }}
                        >
                          <Truck size={13} /> {dispatched ? 'Reassign' : 'Assign Truck & Driver'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}

        {tab === 'resources' && (
          <div className="space-y-6">
            <div className="grid lg:grid-cols-2 gap-6">
              <SectionCard
                title="My Vehicles"
                action={
                  <Button size="sm" variant="secondary" onClick={() => setVehModal(true)}>
                    <Plus size={13} /> Add Vehicle
                  </Button>
                }
                noPadding
              >
                {vehicles.length === 0 ? (
                  <EmptyState title="No vehicles registered" description="Add the trucks or trailers available for Bainz cargo." />
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {vehicles.map((v) => (
                      <div key={v.id} className="p-4 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[#0B1A2E]">
                          {v.registrationNo} ({v.type})
                        </span>
                        <span className="font-mono text-slate-500">Ins: {formatDate(v.insuranceExpiry)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>

              <SectionCard
                title="My Drivers"
                action={
                  <Button size="sm" variant="secondary" onClick={() => setDrvModal(true)}>
                    <Users size={13} /> Add Driver
                  </Button>
                }
                noPadding
              >
                {drivers.length === 0 ? (
                  <EmptyState title="No drivers registered" description="Register drivers so they can receive trip instructions and capture POD." />
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {drivers.map((d) => (
                      <div key={d.id} className="p-4 flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#0B1A2E]">{d.name}</span>
                        <span className="font-mono text-slate-500">
                          {d.licenseNo} · {d.phone}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>

            <SectionCard
              title="Compliance Documents Submitted to Bainz"
              action={
                <Button size="sm" variant="secondary" onClick={() => setDocModal(true)}>
                  <Upload size={13} /> Upload Document
                </Button>
              }
              noPadding
            >
              {complianceDocs.length === 0 ? (
                <EmptyState
                  title="No compliance documents uploaded yet"
                  description="Upload Business Registration, Tax Clearance, and Goods-in-Transit Insurance for Bainz verification."
                />
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {complianceDocs.map((doc) => {
                    const docSt = VERIFICATION_STATUS_META[doc.verificationStatus] || {
                      label: doc.verificationStatus,
                      tone: 'neutral' as const,
                    };
                    return (
                      <div key={doc.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="flex items-start gap-2 font-medium text-[#0B1A2E]">
                            <FileText size={14} className="text-[#0B1A2E] shrink-0 mt-0.5" />
                            <span className="break-words">
                              {doc.title} · {TRANSPORTER_DOC_LABELS[doc.docType] || doc.docType}
                            </span>
                          </span>
                          <span className="font-mono text-slate-500 text-[11px]">
                            {doc.expiryDate ? `Expires ${formatDate(doc.expiryDate)}` : `Uploaded ${formatDate(doc.createdAt)}`}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <StatusText label={docSt.label} tone={docSt.tone} />
                          {user?.transporterId && (
                            <Button
                              size="sm"
                              variant="secondary"
                              onClick={async () => {
                                try {
                                  const { url } = await api.fetchAuthorizedBlobUrl(
                                    `/transporters/${user.transporterId}/documents/${doc.id}/file`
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
                              <Download size={12} /> Download
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>
          </div>
        )}

        {tab === 'billing' && (
          <SectionCard
            title="Submitted Supplier Invoices & Settlement Status"
            action={
              assignments.length > 0 && (
                <Button
                  size="sm"
                  variant="accent"
                  onClick={() => {
                    setInvAsgId(assignments[0]?.id || '');
                    setInvAmount(String(assignments[0]?.agreedAmount || ''));
                    setBillModal(true);
                  }}
                >
                  <Plus size={13} /> Submit Invoice
                </Button>
              )
            }
            noPadding
          >
            {invoices.length === 0 ? (
              <EmptyState title="No invoices submitted" description="Submit your supplier invoice after completing an assigned shipment." />
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {invoices.map((i) => {
                  const st = FINANCIAL_STATUS_META[i.status] || { label: i.status, tone: 'neutral' as const };
                  return (
                    <div key={i.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <p className="font-mono font-bold text-[#0B1A2E]">
                          {i.supplierInvoiceNo} · {i.trackingNumber}
                        </p>
                        <p className="text-slate-500 font-mono">Date: {formatDate(i.invoiceDate)}</p>
                      </div>
                      <div className="flex items-center gap-4 font-mono">
                        <div className="text-right">
                          <p className="font-semibold text-[#0B1A2E]">{formatMoney(i.amount, i.currency)}</p>
                          <p className="text-emerald-700">Paid: {formatMoney(i.paidAmount, i.currency)}</p>
                        </div>
                        <StatusText label={st.label} tone={st.tone} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        )}
        </div>
      </PortalShell>

      {/* Modals */}
      <Modal open={Boolean(quoteRfq)} onClose={() => setQuoteRfq(null)} title={`Submit Quotation · ${quoteRfq?.rfqNumber || ''}`}>
        <form onSubmit={handleSubmitBid} className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            <FormField label="Quoted Rate" required>
              <input type="number" step="0.01" className="bcl-input font-mono" value={bidAmount} onChange={(e) => setBidAmount(e.target.value)} required />
            </FormField>
            <FormField label="Currency">
              <select className="bcl-input" value={bidCurr} onChange={(e) => setBidCurr(e.target.value)}>
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="FX to UGX">
              <input
                type="number"
                step="0.01"
                className="bcl-input font-mono"
                disabled={bidCurr === 'UGX'}
                value={bidCurr === 'UGX' ? '1' : bidFx}
                onChange={(e) => setBidFx(e.target.value)}
              />
            </FormField>
          </div>
          <FormField label="Estimated Transit Days">
            <input type="number" className="bcl-input font-mono" value={bidDays} onChange={(e) => setBidDays(e.target.value)} />
          </FormField>
          <FormField label="Notes / Equipment Availability">
            <textarea className="bcl-input min-h-[70px]" value={bidNotes} onChange={(e) => setBidNotes(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setQuoteRfq(null)}>
              Cancel
            </Button>
            <Button type="submit">
              <CheckCircle2 size={14} /> Submit Competitive Bid
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(dispatchAsg)} onClose={() => setDispatchAsg(null)} title={`Assign Vehicle & Driver · ${dispatchAsg?.assignmentNumber || ''}`}>
        <form onSubmit={handleDispatch} className="space-y-4">
          <FormField label="Select Your Vehicle" required>
            <select className="bcl-input" value={selVeh} onChange={(e) => setSelVeh(e.target.value)} required>
              <option value="">Choose vehicle...</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.registrationNo} ({v.type})
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Select Your Driver" required>
            <select className="bcl-input" value={selDrv} onChange={(e) => setSelDrv(e.target.value)} required>
              <option value="">Choose driver...</option>
              {drivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.phone})
                </option>
              ))}
            </select>
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDispatchAsg(null)}>
              Cancel
            </Button>
            <Button type="submit">Confirm Dispatch</Button>
          </div>
        </form>
      </Modal>

      <Modal open={vehModal} onClose={() => setVehModal(false)} title="Add Vehicle">
        <form onSubmit={handleAddVehicle} className="space-y-4">
          <FormField label="Registration Number" required>
            <input className="bcl-input font-mono uppercase" value={vReg} onChange={(e) => setVReg(e.target.value)} required />
          </FormField>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
            <FormField label="Type">
              <select className="bcl-input" value={vType} onChange={(e) => setVType(e.target.value)}>
                {VEHICLE_TYPES.map((vt) => (
                  <option key={vt} value={vt}>
                    {vt}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Capacity (t)" required>
              <input type="number" min="0.1" step="0.1" className="bcl-input font-mono" value={vCap} onChange={(e) => setVCap(e.target.value)} required />
            </FormField>
          </div>
          <FormField label="Insurance Expiry">
            <input type="date" className="bcl-input font-mono" value={vIns} onChange={(e) => setVIns(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setVehModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Vehicle</Button>
          </div>
        </form>
      </Modal>

      <Modal open={drvModal} onClose={() => setDrvModal(false)} title="Add Driver">
        <form onSubmit={handleAddDriver} className="space-y-4">
          <FormField label="Full Name" required>
            <input className="bcl-input" value={dName} onChange={(e) => setDName(e.target.value)} required />
          </FormField>
          <FormField label="Phone" required>
            <input className="bcl-input font-mono" value={dPhone} onChange={(e) => setDPhone(e.target.value)} required />
          </FormField>
          <FormField label="Driving Licence No." required>
            <input className="bcl-input font-mono" value={dLic} onChange={(e) => setDLic(e.target.value)} required />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDrvModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Driver</Button>
          </div>
        </form>
      </Modal>

      <Modal open={billModal} onClose={() => setBillModal(false)} title="Submit Supplier Invoice to Bainz Finance">
        <form onSubmit={handleSubmitBill} className="space-y-4">
          <FormField label="Awarded Assignment" required>
            <select
              className="bcl-input"
              value={invAsgId}
              onChange={(e) => {
                setInvAsgId(e.target.value);
                const found = assignments.find((a) => a.id === e.target.value);
                if (found) setInvAmount(String(found.agreedAmount || ''));
              }}
              required
            >
              {assignments.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.assignmentNumber} — {a.trackingNumber}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Your Invoice Number" required>
            <input className="bcl-input font-mono" value={invNo} onChange={(e) => setInvNo(e.target.value)} required />
          </FormField>
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
            <FormField label="Amount" required>
              <input type="number" step="0.01" className="bcl-input font-mono" value={invAmount} onChange={(e) => setInvAmount(e.target.value)} required />
            </FormField>
            <FormField label="Invoice Date" required>
              <input type="date" className="bcl-input font-mono" value={invDate} onChange={(e) => setInvDate(e.target.value)} required />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setBillModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Submit for Approval</Button>
          </div>
        </form>
      </Modal>

      <Modal open={docModal} onClose={() => setDocModal(false)} title="Upload Partner Compliance Document">
        <form onSubmit={handleUploadDoc} className="space-y-4">
          <FormField label="Compliance Type">
            <select className="bcl-input" value={docType} onChange={(e) => setDocType(e.target.value)}>
              {Object.entries(TRANSPORTER_DOC_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Document Title" required>
            <input className="bcl-input" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} required />
          </FormField>
          <FormField label="Expiry Date">
            <input type="date" className="bcl-input font-mono" value={docExpiry} onChange={(e) => setDocExpiry(e.target.value)} />
          </FormField>
          <input type="file" accept=".pdf,image/jpeg,image/png,image/webp" onChange={(e) => setDocFile(e.target.files?.[0] || null)} required className="text-xs" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDocModal(false)}>
              Cancel
            </Button>
            <Button type="submit">
              <ShieldCheck size={14} /> Upload
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
