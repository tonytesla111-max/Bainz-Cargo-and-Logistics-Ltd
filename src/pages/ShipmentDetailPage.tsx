import { ArrowLeft, CheckCircle2, Download, FileText, MapPin, Plus, ShieldCheck, Upload } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CorridorMap } from '../components/CorridorMap';
import { PiloTabHero } from '../components/PiloTabHero';
import { SignaturePad } from '../components/SignaturePad';
import { AlertBanner, Button, FormField, Modal, SectionCard, StatusText } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, getRealtimeSocket } from '../lib/api';
import {
  CUSTOMS_STATUS_META,
  DOCUMENT_TYPE_LABELS,
  formatDate,
  formatDateTime,
  formatUgx,
  LEG_MODES,
  LEG_STATUS_META,
  SHIPMENT_STATUS_META,
} from '../lib/format';

interface ShipmentDetailResponse {
  shipment: Record<string, unknown>;
  items: Array<{ id: string; description: string; hsCode?: string; quantity: number; packageType?: string; weightKg?: number }>;
  legs: Array<{
    id: string;
    legSequence: number;
    transportMode: string;
    originLocation: string;
    originCountry: string;
    destLocation: string;
    destCountry: string;
    transporterId?: string | null;
    transporterName?: string | null;
    externalCarrierName?: string | null;
    vehicleReg?: string | null;
    driverName?: string | null;
    driverPhone?: string | null;
    status: string;
    estimatedArrival?: string | null;
    actualArrival?: string | null;
    convertedCostUgx?: number | null;
  }>;
  customsCases: Array<{
    id: string;
    caseNumber: string;
    clearanceLocation: string;
    declarationRef?: string | null;
    regimeType: string;
    status: string;
    clearingAgentName?: string | null;
    convertedTotalUgx: number;
  }>;
  documents: Array<{
    id: string;
    docType: string;
    title: string;
    referenceNo?: string | null;
    originalName: string;
    expiryDate?: string | null;
    isCustomerVisible: number;
    createdAt: string;
  }>;
  trackingEvents: Array<{
    id: string;
    status: string;
    location: string;
    city?: string | null;
    country?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    isIncident: number;
    notes?: string | null;
    recordedAt: string;
    recordedByName?: string | null;
  }>;
  gpsLocations: Array<{
    id: string;
    latitude: number;
    longitude: number;
    speedKmh?: number | null;
    recordedAt: string;
    driverName?: string | null;
    vehicleReg?: string | null;
  }>;
  deliveryConfirmations: Array<{
    id: string;
    recipientName: string;
    recipientPhone?: string | null;
    recipientIdNumber?: string | null;
    signatureDataUrl?: string | null;
    conditionNotes?: string | null;
    deliveredAt: string;
    confirmedByName?: string | null;
  }>;
  economics: {
    billedRevenueUgx: number;
    agreedRevenueUgx: number;
    cashReceivedUgx: number;
    transporterAccruedUgx: number;
    transporterPaidUgx: number;
    clearingAccruedUgx: number;
    handlingAccruedUgx: number;
    otherExpensesAccruedUgx: number;
    totalAccruedCostsUgx: number;
    totalPaidCostsUgx: number;
    grossContributionAccruedUgx: number;
    grossMarginPct: number;
    cashContributionUgx: number;
  } | null;
}

export function ShipmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { hasRole } = useAuth();
  const canOperate = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS');
  const canUpload = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT', 'TRANSPORTER_ADMIN', 'DRIVER');
  const canConfirmPod = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN', 'DRIVER');

  const [data, setData] = useState<ShipmentDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Modals
  const [trackOpen, setTrackOpen] = useState(false);
  const [legOpen, setLegOpen] = useState(false);
  const [docOpen, setDocOpen] = useState(false);
  const [podOpen, setPodOpen] = useState(false);

  // Tracking form
  const [trStatus, setTrStatus] = useState('IN_TRANSIT');
  const [trLocation, setTrLocation] = useState('');
  const [trCountry, setTrCountry] = useState('Uganda');
  const [trNotes, setTrNotes] = useState('');
  const [trIncident, setTrIncident] = useState(false);

  // Add leg form
  const [legMode, setLegMode] = useState('ROAD');
  const [legOrigin, setLegOrigin] = useState('');
  const [legOriginCountry, setLegOriginCountry] = useState('Kenya');
  const [legDest, setLegDest] = useState('');
  const [legDestCountry, setLegDestCountry] = useState('Uganda');
  const [legCarrier, setLegCarrier] = useState('');

  // Upload doc form
  const [docType, setDocType] = useState('COMMERCIAL_INVOICE');
  const [docTitle, setDocTitle] = useState('');
  const [docRef, setDocRef] = useState('');
  const [docExpiry, setDocExpiry] = useState('');
  const [docVisible, setDocVisible] = useState(true);
  const [docFile, setDocFile] = useState<File | null>(null);

  // POD form
  const [podLegId, setPodLegId] = useState('');
  const [podRecipient, setPodRecipient] = useState('');
  const [podPhone, setPodPhone] = useState('+256');
  const [podIdNo, setPodIdNo] = useState('');
  const [podNotes, setPodNotes] = useState('');
  const [podSignature, setPodSignature] = useState<string | null>(null);
  const [podMarkFinal, setPodMarkFinal] = useState(true);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    try {
      const res = await api.get<ShipmentDetailResponse>(`/shipments/${id}`);
      setData(res);
      if (res.legs.length > 0 && !podLegId) {
        setPodLegId(res.legs[res.legs.length - 1].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load shipment details.');
    } finally {
      setLoading(false);
    }
  }, [id, podLegId]);

  useEffect(() => {
    void loadDetail();
    const socket = getRealtimeSocket();
    if (!socket || !id) return;
    socket.emit('join_shipment', id);
    const refresh = () => void loadDetail();
    socket.on('shipment_updated', refresh);
    socket.on('gps_update', refresh);
    return () => {
      socket.emit('leave_shipment', id);
      socket.off('shipment_updated', refresh);
      socket.off('gps_update', refresh);
    };
  }, [id, loadDetail]);

  const handleAddTracking = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError(null);
    try {
      await api.post(`/shipments/${id}/tracking`, {
        status: trStatus,
        location: trLocation,
        country: trCountry,
        notes: trNotes || null,
        isIncident: trIncident,
        isPublic: true,
      });
      setTrackOpen(false);
      setTrLocation('');
      setTrNotes('');
      setTrIncident(false);
      setSuccess('Tracking milestone recorded.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to log milestone.');
    }
  };

  const handleAddLeg = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError(null);
    try {
      await api.post(`/shipments/${id}/legs`, {
        transportMode: legMode,
        originLocation: legOrigin,
        originCountry: legOriginCountry,
        destLocation: legDest,
        destCountry: legDestCountry,
        externalCarrierName: legCarrier || null,
      });
      setLegOpen(false);
      setLegOrigin('');
      setLegDest('');
      setLegCarrier('');
      setSuccess('Transport leg appended to shipment journey.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to add leg.');
    }
  };

  const handleUpdateLegStatus = async (legId: string, status: string) => {
    if (!id) return;
    setError(null);
    try {
      await api.patch(`/shipments/${id}/legs/${legId}`, { status });
      setSuccess(`Leg status updated to ${status.replace(/_/g, ' ')}.`);
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update leg status.');
    }
  };

  const handleUploadDoc = async (e: FormEvent) => {
    e.preventDefault();
    if (!id || !docFile) return;
    setError(null);
    const fd = new FormData();
    fd.append('file', docFile);
    fd.append('docType', docType);
    fd.append('title', docTitle);
    if (docRef) fd.append('referenceNo', docRef);
    if (docExpiry) fd.append('expiryDate', docExpiry);
    fd.append('isCustomerVisible', String(docVisible));
    try {
      await api.upload(`/shipments/${id}/documents`, fd);
      setDocOpen(false);
      setDocTitle('');
      setDocRef('');
      setDocExpiry('');
      setDocFile(null);
      setSuccess('Document uploaded and verified.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Document upload failed.');
    }
  };

  const handleDownloadDoc = async (docId: string, fileName: string) => {
    if (!id) return;
    try {
      const { url } = await api.fetchAuthorizedBlobUrl(`/shipments/${id}/documents/${docId}/file`);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to download document.');
    }
  };

  const handlePodSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError(null);
    try {
      await api.post(`/shipments/${id}/deliver`, {
        shipmentLegId: podLegId || null,
        recipientName: podRecipient,
        recipientPhone: podPhone || null,
        recipientIdNumber: podIdNo || null,
        signatureDataUrl: podSignature,
        conditionNotes: podNotes || null,
        markFinalDelivery: podMarkFinal,
      });
      setPodOpen(false);
      setPodRecipient('');
      setPodNotes('');
      setPodSignature(null);
      setSuccess('Digital delivery confirmation recorded.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to record delivery confirmation.');
    }
  };

  if (loading) {
    return <div className="p-8 text-sm text-slate-500">Loading shipment dossier...</div>;
  }

  if (!data) {
    return (
      <div className="space-y-4">
        <Link to="/shipments" className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0B1A2E] hover:underline">
          <ArrowLeft size={14} /> Back to Shipments
        </Link>
        <AlertBanner type="error" message={error || 'Shipment not found.'} />
      </div>
    );
  }

  const s = data.shipment;
  const st = SHIPMENT_STATUS_META[String(s.status)] || { label: String(s.status), tone: 'neutral' as const };
  const trail = [
    ...data.gpsLocations.map((g) => ({
      lat: Number(g.latitude),
      lng: Number(g.longitude),
      label: `Driver GPS${g.vehicleReg ? ` (${g.vehicleReg})` : ''}`,
      time: formatDateTime(g.recordedAt),
    })),
    ...data.trackingEvents
      .filter((t) => t.latitude != null && t.longitude != null)
      .map((t) => ({
        lat: Number(t.latitude),
        lng: Number(t.longitude),
        label: t.location,
        time: formatDateTime(t.recordedAt),
      })),
  ];

  const completedLegs = data.legs.filter((l) => l.status === 'COMPLETED').length;
  const legProgressPct = data.legs.length > 0 ? Math.round((completedLegs / data.legs.length) * 100) : 0;

  return (
    <div className="space-y-4">
      <div className="space-y-2.5">
        <Link to="/shipments" className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-[#0B1A2E]">
          <ArrowLeft size={14} /> Back to Cargo &amp; Shipments
        </Link>

        <PiloTabHero
          title={`${String(s.trackingNumber)} · ${String(s.originCity)} → ${String(s.destCity)}`}
          subtitle={`${String(s.customerName)} · ${String(s.shipmentMode)} (${String(s.cargoScope).replace(/_/g, ' ')})`}
          focusOrigin={String(s.originCity)}
          focusDest={String(s.destCity)}
          mapTrail={trail}
          focusCta={canOperate ? { label: 'Log Milestone', onClick: () => setTrackOpen(true) } : undefined}
          primaryAction={
            canConfirmPod && s.status !== 'DELIVERED'
              ? {
                  title: 'Confirm delivery (POD)',
                  subtitle: 'Capture recipient signature & handover',
                  onClick: () => setPodOpen(true),
                }
              : canUpload
                ? {
                    title: 'Upload cargo document',
                    subtitle: `${data.documents.length} file(s) attached to dossier`,
                    onClick: () => setDocOpen(true),
                  }
                : {
                    title: 'Delivery completed',
                    subtitle: `${data.deliveryConfirmations.length} POD confirmation(s) saved`,
                    to: `/track?code=${encodeURIComponent(String(s.trackingNumber))}`,
                  }
          }
          leftMetric={{
            value: `${completedLegs}/${data.legs.length}`,
            label: 'Legs Completed',
            subtext: `${data.trackingEvents.length} milestones`,
          }}
          rightMetric={{
            value: data.economics
              ? formatUgx(data.economics.grossContributionAccruedUgx)
              : `${legProgressPct}% Done`,
            label: data.economics ? 'Gross Contribution' : 'Journey Progress',
            subtext: data.economics
              ? `Margin ${data.economics.grossMarginPct}% · ${legProgressPct}% legs`
              : `${data.customsCases.length} customs case(s)`,
            progressPct: legProgressPct,
          }}
        />
      </div>

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      {/* Top Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 bg-white border border-black/[0.06] rounded-3xl p-4 text-xs shadow-[0_2px_10px_rgba(11,26,46,0.03)]">
        <div>
          <p className="text-slate-500">Current Status</p>
          <div className="mt-1">
            <StatusText label={st.label} tone={st.tone} />
          </div>
        </div>
        <div>
          <p className="text-slate-500">Waybill / B/L / AWB</p>
          <p className="font-mono font-semibold text-slate-900 mt-1">{String(s.waybillOrBlNo || '—')}</p>
        </div>
        <div>
          <p className="text-slate-500">Weight / Volume</p>
          <p className="font-mono font-semibold text-slate-900 mt-1">
            {s.weightKg ? `${Number(s.weightKg).toLocaleString()} ${String(s.weightUnit || 'kg')}` : '—'}
            {s.volumeCbm ? ` · ${String(s.volumeCbm)} CBM` : ''}
          </p>
        </div>
        <div>
          <p className="text-slate-500">Customs / Border</p>
          <p className="font-semibold text-slate-900 mt-1">{String(s.customsClearanceLocation || s.borderPost || '—')}</p>
        </div>
        <div>
          <p className="text-slate-500">Delivery Deadline</p>
          <p className="font-mono font-semibold text-slate-900 mt-1">
            {s.actualDelivery ? `Delivered ${formatDate(String(s.actualDelivery))}` : formatDate(String(s.deliveryDeadline || ''))}
          </p>
        </div>
      </div>

      {/* Accrued vs Cash Gross Contribution (Internal Staff Only) */}
      {data.economics && (
        <SectionCard
          title="Shipment Gross Contribution (Accrued vs. Cash)"
          subtitle="True freight-forwarding profitability distinguishing billed vs. received and accrued vs. paid direct costs"
        >
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 text-xs">
            <div className="p-4 rounded-2xl bg-[#F3F6FA] border border-black/[0.05]">
              <p className="text-slate-500">Customer Revenue (Billed)</p>
              <p className="font-mono text-base font-bold text-[#0B1A2E] mt-1">
                {formatUgx(data.economics.billedRevenueUgx || data.economics.agreedRevenueUgx)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Cash received: {formatUgx(data.economics.cashReceivedUgx)}</p>
            </div>
            <div className="p-4 rounded-2xl bg-[#F3F6FA] border border-black/[0.05]">
              <p className="text-slate-500">Transporter Cost</p>
              <p className="font-mono text-base font-bold text-[#0B1A2E] mt-1">{formatUgx(data.economics.transporterAccruedUgx)}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">Paid out: {formatUgx(data.economics.transporterPaidUgx)}</p>
            </div>
            <div className="p-4 rounded-2xl bg-[#F3F6FA] border border-black/[0.05]">
              <p className="text-slate-500">Clearing, Handling &amp; Other</p>
              <p className="font-mono text-base font-bold text-[#0B1A2E] mt-1">
                {formatUgx(
                  data.economics.clearingAccruedUgx + data.economics.handlingAccruedUgx + data.economics.otherExpensesAccruedUgx
                )}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Clearing: {formatUgx(data.economics.clearingAccruedUgx)}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-[#0B1A2E] text-white">
              <p className="text-white/60 font-medium">Gross Contribution (Accrued)</p>
              <p className="font-mono text-base font-bold text-[#FF6B00] mt-1">
                {formatUgx(data.economics.grossContributionAccruedUgx)}
              </p>
              <p className="text-[11px] text-white/70 font-mono mt-0.5">Margin: {data.economics.grossMarginPct}%</p>
            </div>
            <div className="p-4 rounded-2xl bg-[#E6ECF4]">
              <p className="text-slate-600">Net Cash Position</p>
              <p className={`font-mono text-base font-bold mt-1 ${data.economics.cashContributionUgx >= 0 ? 'text-[#0B1A2E]' : 'text-amber-700'}`}>
                {formatUgx(data.economics.cashContributionUgx)}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">Received minus paid costs</p>
            </div>
          </div>
        </SectionCard>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Left: Multi-Leg Journey, Customs, Documents, POD */}
        <div className="lg:col-span-7 space-y-6">
          <SectionCard
            title="Ordered Transport Legs"
            subtitle="Multi-stage coordination across shipping lines, airlines, and verified independent transporters"
            action={
              canOperate && (
                <Button size="sm" variant="secondary" onClick={() => setLegOpen(true)}>
                  <Plus size={13} /> Add Leg
                </Button>
              )
            }
          >
            <div className="space-y-3">
              {data.legs.map((leg) => {
                const lm = LEG_STATUS_META[leg.status] || { label: leg.status, tone: 'neutral' as const };
                return (
                  <div key={leg.id} className="p-4 rounded-2xl border border-black/[0.06] bg-[#F3F6FA]/70 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-[#0B1A2E]">
                          <span className="font-mono text-[#0B1A2E] mr-2">Leg {leg.legSequence}</span>
                          {leg.originLocation} → {leg.destLocation}
                        </p>
                        <p className="text-xs text-slate-600 mt-0.5">
                          Mode: <span className="font-mono font-medium">{leg.transportMode}</span> · Partner:{' '}
                          <span className="font-medium text-slate-900">
                            {leg.transporterName || leg.externalCarrierName || 'Awaiting Transporter Procurement'}
                          </span>
                        </p>
                        {(leg.vehicleReg || leg.driverName) && (
                          <p className="text-xs text-slate-500 mt-0.5 font-mono">
                            Vehicle: {leg.vehicleReg || '—'} · Driver: {leg.driverName || '—'} {leg.driverPhone ? `(${leg.driverPhone})` : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end gap-1.5">
                        <StatusText label={lm.label} tone={lm.tone} />
                        {leg.convertedCostUgx ? (
                          <span className="text-[11px] font-mono text-slate-500">Cost: {formatUgx(leg.convertedCostUgx)}</span>
                        ) : null}
                      </div>
                    </div>

                    {canOperate && leg.status !== 'COMPLETED' && (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200/80">
                        <span className="text-[11px] text-slate-500">Update leg status:</span>
                        {(['ASSIGNED', 'COLLECTED', 'IN_TRANSIT', 'ARRIVED', 'DELAYED', 'COMPLETED'] as const).map((nextSt) => (
                          <button
                            key={nextSt}
                            type="button"
                            disabled={leg.status === nextSt}
                            onClick={() => handleUpdateLegStatus(leg.id, nextSt)}
                            className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                              leg.status === nextSt
                                ? 'bg-[#0B1A2E] text-[#FF6B00] border-[#0B1A2E]'
                                : 'bg-white text-slate-700 border-black/[0.08] hover:bg-[#E6ECF4]'
                            }`}
                          >
                            {nextSt.replace(/_/g, ' ')}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </SectionCard>

          {/* Customs Cases */}
          {data.customsCases.length > 0 && (
            <SectionCard
              title="Customs Clearance Cases"
              action={
                <Link to="/customs" className="text-xs font-semibold text-[#0B1A2E] hover:underline">
                  Manage in Customs Dept
                </Link>
              }
            >
              <div className="space-y-2.5">
                {data.customsCases.map((cc) => {
                  const cm = CUSTOMS_STATUS_META[cc.status] || { label: cc.status, tone: 'neutral' as const };
                  return (
                    <div key={cc.id} className="p-3.5 rounded-2xl border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div>
                        <p className="font-mono font-semibold text-slate-900">
                          {cc.caseNumber} · {cc.clearanceLocation} ({cc.regimeType})
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          Agent: {cc.clearingAgentName || 'Unassigned'}
                          {cc.declarationRef ? ` · Decl Ref: ${cc.declarationRef}` : ''}
                        </p>
                      </div>
                      <StatusText label={cm.label} tone={cm.tone} />
                    </div>
                  );
                })}
              </div>
            </SectionCard>
          )}

          {/* Document Vault */}
          <SectionCard
            title="Cargo & Customs Document Vault"
            subtitle="PDF, JPEG, PNG, and WebP files with expiry tracking"
            action={
              canUpload && (
                <Button size="sm" variant="secondary" onClick={() => setDocOpen(true)}>
                  <Upload size={13} /> Upload Doc
                </Button>
              )
            }
          >
            {data.documents.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No documents uploaded for this shipment yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {data.documents.map((doc) => (
                  <div key={doc.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-start gap-2.5">
                      <FileText size={16} className="text-[#0B1A2E] mt-0.5 shrink-0" />
                      <div>
                        <p className="font-semibold text-slate-900">{doc.title}</p>
                        <p className="text-slate-500">
                          {DOCUMENT_TYPE_LABELS[doc.docType] || doc.docType}
                          {doc.referenceNo ? ` · Ref: ${doc.referenceNo}` : ''}
                          {doc.expiryDate ? ` · Expires ${formatDate(doc.expiryDate)}` : ''}
                          {!doc.isCustomerVisible ? ' · Internal Only' : ''}
                        </p>
                      </div>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => handleDownloadDoc(doc.id, doc.originalName)}>
                      <Download size={13} /> Download
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          {/* Delivery Confirmations (POD) */}
          {data.deliveryConfirmations.length > 0 && (
            <SectionCard title="Proof of Delivery (Digital Confirmations)">
              <div className="space-y-4">
                {data.deliveryConfirmations.map((pod) => (
                  <div key={pod.id} className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/40 flex flex-wrap items-start justify-between gap-4">
                    <div className="text-xs space-y-1">
                      <p className="font-semibold text-emerald-900 flex items-center gap-1.5">
                        <ShieldCheck size={15} /> Received by {pod.recipientName}
                      </p>
                      <p className="text-slate-600 font-mono">
                        Delivered: {formatDateTime(pod.deliveredAt)}
                        {pod.recipientIdNumber ? ` · ID: ${pod.recipientIdNumber}` : ''}
                      </p>
                      {pod.conditionNotes && <p className="text-slate-700">{pod.conditionNotes}</p>}
                    </div>
                    {pod.signatureDataUrl && (
                      <img
                        src={pod.signatureDataUrl}
                        alt="Recipient signature"
                        className="h-16 bg-white border border-slate-200 rounded-xl p-1"
                      />
                    )}
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
        </div>

        {/* Right: Map & Tracking Timeline */}
        <div className="lg:col-span-5 space-y-6">
          <SectionCard title="Corridor & Real GPS Trail" subtitle="Consent-verified driver GPS pings and recorded checkpoints">
            <CorridorMap
              points={[]}
              focusOrigin={String(s.originCity)}
              focusDest={String(s.destCity)}
              trail={trail}
              height={360}
              mobileHeight={270}
            />
            {data.gpsLocations.length > 0 && (
              <p className="text-[11px] font-mono text-slate-500 mt-2">
                Latest real GPS fix: {Number(data.gpsLocations[0].latitude).toFixed(4)}, {Number(data.gpsLocations[0].longitude).toFixed(4)} at{' '}
                {formatDateTime(data.gpsLocations[0].recordedAt)}
              </p>
            )}
          </SectionCard>

          <SectionCard title="Milestone Timeline">
            <ol className="space-y-3.5">
              {data.trackingEvents.map((ev) => {
                const sm = SHIPMENT_STATUS_META[ev.status] || { label: ev.status, tone: 'neutral' as const };
                return (
                  <li key={ev.id} className="text-xs pb-3 border-b border-slate-100 last:border-0 last:pb-0">
                    <div className="flex items-center justify-between gap-2">
                      <StatusText label={sm.label} tone={ev.isIncident ? 'danger' : sm.tone} />
                      <span className="font-mono text-slate-400">{formatDateTime(ev.recordedAt)}</span>
                    </div>
                    <p className="font-semibold text-slate-900 mt-1">
                      {ev.location}
                      {ev.country ? `, ${ev.country}` : ''}
                    </p>
                    {ev.notes && <p className="text-slate-600 mt-0.5">{ev.notes}</p>}
                  </li>
                );
              })}
            </ol>
          </SectionCard>

          {data.items.length > 0 && (
            <SectionCard title="Cargo Line Items">
              <div className="divide-y divide-slate-100 text-xs">
                {data.items.map((it) => (
                  <div key={it.id} className="py-2 flex justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900">{it.description}</p>
                      <p className="text-slate-500 font-mono">
                        Qty: {it.quantity} {it.packageType || 'units'}
                        {it.hsCode ? ` · HS ${it.hsCode}` : ''}
                      </p>
                    </div>
                    <span className="font-mono text-slate-700">{it.weightKg ? `${it.weightKg} kg` : '—'}</span>
                  </div>
                ))}
              </div>
            </SectionCard>
          )}
        </div>
      </div>

      {/* Log Milestone Modal */}
      <Modal open={trackOpen} onClose={() => setTrackOpen(false)} title="Record Tracking Milestone">
        <form onSubmit={handleAddTracking} className="space-y-4">
          <FormField label="Milestone Status" required>
            <select className="bcl-input" value={trStatus} onChange={(e) => setTrStatus(e.target.value)}>
              {Object.entries(SHIPMENT_STATUS_META)
                .filter(([k]) => k !== 'DELIVERED')
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
            </select>
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Location / Checkpoint" required>
              <input className="bcl-input" value={trLocation} onChange={(e) => setTrLocation(e.target.value)} placeholder="e.g. Malaba OSBP Gate" required />
            </FormField>
            <FormField label="Country">
              <input className="bcl-input" value={trCountry} onChange={(e) => setTrCountry(e.target.value)} />
            </FormField>
          </div>
          <FormField label="Milestone Notes">
            <textarea className="bcl-input min-h-[80px]" value={trNotes} onChange={(e) => setTrNotes(e.target.value)} placeholder="Observed status, seal number, or border clearance details..." />
          </FormField>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={trIncident} onChange={(e) => setTrIncident(e.target.checked)} />
            Flag as Delay / Exception Incident (notifies Operations &amp; Customer)
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setTrackOpen(false)}>Cancel</Button>
            <Button type="submit">Save Milestone</Button>
          </div>
        </form>
      </Modal>

      {/* Add Transport Leg Modal */}
      <Modal open={legOpen} onClose={() => setLegOpen(false)} title="Add Transport Leg">
        <form onSubmit={handleAddLeg} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Mode" required>
              <select className="bcl-input" value={legMode} onChange={(e) => setLegMode(e.target.value)}>
                {LEG_MODES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </FormField>
            <FormField label="External Carrier (Sea/Air line)">
              <input className="bcl-input" value={legCarrier} onChange={(e) => setLegCarrier(e.target.value)} placeholder="Optional e.g. Maersk / Emirates SkyCargo" />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Origin Location" required>
              <input className="bcl-input" value={legOrigin} onChange={(e) => setLegOrigin(e.target.value)} required />
            </FormField>
            <FormField label="Origin Country" required>
              <input className="bcl-input" value={legOriginCountry} onChange={(e) => setLegOriginCountry(e.target.value)} required />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Destination Location" required>
              <input className="bcl-input" value={legDest} onChange={(e) => setLegDest(e.target.value)} required />
            </FormField>
            <FormField label="Destination Country" required>
              <input className="bcl-input" value={legDestCountry} onChange={(e) => setLegDestCountry(e.target.value)} required />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setLegOpen(false)}>Cancel</Button>
            <Button type="submit">Append Leg</Button>
          </div>
        </form>
      </Modal>

      {/* Upload Document Modal */}
      <Modal open={docOpen} onClose={() => setDocOpen(false)} title="Upload Shipment Document">
        <form onSubmit={handleUploadDoc} className="space-y-4">
          <FormField label="Document Type" required>
            <select className="bcl-input" value={docType} onChange={(e) => setDocType(e.target.value)}>
              {Object.entries(DOCUMENT_TYPE_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Document Title" required>
            <input className="bcl-input" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} placeholder="e.g. Commercial Invoice #INV-992" required />
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Reference Number">
              <input className="bcl-input font-mono" value={docRef} onChange={(e) => setDocRef(e.target.value)} />
            </FormField>
            <FormField label="Expiry Date (for Permits/Insurance)">
              <input type="date" className="bcl-input font-mono" value={docExpiry} onChange={(e) => setDocExpiry(e.target.value)} />
            </FormField>
          </div>
          <FormField label="Attach File (PDF, JPEG, PNG, WebP — max 15MB)" required>
            <input type="file" accept=".pdf,image/jpeg,image/png,image/webp" onChange={(e) => setDocFile(e.target.files?.[0] || null)} required className="text-xs" />
          </FormField>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={docVisible} onChange={(e) => setDocVisible(e.target.checked)} />
            Visible to Customer in Customer Portal
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDocOpen(false)}>Cancel</Button>
            <Button type="submit">Upload Document</Button>
          </div>
        </form>
      </Modal>

      {/* Digital POD Confirmation Modal */}
      <Modal open={podOpen} onClose={() => setPodOpen(false)} title="Digital Delivery Confirmation (POD)">
        <form onSubmit={handlePodSubmit} className="space-y-4">
          {data.legs.length > 0 && (
            <FormField label="Transport Leg Completed">
              <select className="bcl-input" value={podLegId} onChange={(e) => setPodLegId(e.target.value)}>
                {data.legs.map((l) => (
                  <option key={l.id} value={l.id}>
                    Leg {l.legSequence}: {l.originLocation} → {l.destLocation} ({l.status})
                  </option>
                ))}
              </select>
            </FormField>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Recipient Full Name" required>
              <input className="bcl-input" value={podRecipient} onChange={(e) => setPodRecipient(e.target.value)} placeholder="Person receiving cargo" required />
            </FormField>
            <FormField label="Recipient Phone">
              <input className="bcl-input font-mono" value={podPhone} onChange={(e) => setPodPhone(e.target.value)} />
            </FormField>
          </div>
          <FormField label="Recipient National ID / Staff ID">
            <input className="bcl-input font-mono" value={podIdNo} onChange={(e) => setPodIdNo(e.target.value)} />
          </FormField>
          <FormField label="Cargo Condition & Handover Notes">
            <textarea className="bcl-input min-h-[70px]" value={podNotes} onChange={(e) => setPodNotes(e.target.value)} placeholder="All packages intact, seal verified..." />
          </FormField>
          <div>
            <p className="text-xs font-medium text-slate-700 mb-1.5">Recipient Digital Signature</p>
            <SignaturePad onChange={setPodSignature} />
          </div>
          {canOperate && (
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={podMarkFinal} onChange={(e) => setPodMarkFinal(e.target.checked)} />
              Mark overall shipment as Final Delivery Completed
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setPodOpen(false)}>Cancel</Button>
            <Button type="submit">Confirm Delivery &amp; Save POD</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
