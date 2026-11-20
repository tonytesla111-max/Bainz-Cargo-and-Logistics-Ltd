import {
  ArrowLeft,
  Download,
  ExternalLink,
  Eye,
  FileText,
  MapPin,
  Navigation,
  ShieldAlert,
  Trash2,
  Truck,
  Upload,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CorridorMap } from '../components/CorridorMap';
import {
  AlertBanner,
  Button,
  FormField,
  Modal,
  SectionCard,
  StatusText,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, getRealtimeSocket } from '../lib/api';
import {
  ALL_SHIPMENT_STATUSES,
  CUSTOMS_STATUS_META,
  DOCUMENT_TYPE_LABELS,
  formatDateEAT,
  formatDateTimeEAT,
  formatMoney,
  formatWeight,
  SHIPMENT_STATUS_META,
} from '../lib/format';

interface ShipmentDetailData {
  id: string;
  shipmentNumber: string;
  trackingNumber: string;
  shipperCompanyId: string;
  shipperName: string;
  shipperPhone?: string | null;
  consigneeName?: string | null;
  consigneePhone?: string | null;
  cargoScope: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  borderPost?: string | null;
  customsStatus: string;
  customsReference?: string | null;
  waybillNo?: string | null;
  weightKg?: number | null;
  weightUnit: string;
  quantity: number;
  freightAmount?: number | null;
  currency: string;
  loadingDate: string;
  expectedDelivery?: string | null;
  actualDelivery?: string | null;
  status: string;
  notes?: string | null;
  vehicleId?: string | null;
  vehicleReg?: string | null;
  vehicleType?: string | null;
  driverId?: string | null;
  driverName?: string | null;
  driverPhone?: string | null;
  goodsTypeName?: string | null;
  trackingEvents: Array<{
    id: string;
    status: string;
    location: string;
    city?: string | null;
    country?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    notes?: string | null;
    isPublic: number;
    recordedByName?: string | null;
    recordedAt: string;
  }>;
  documents: Array<{
    id: string;
    docType: string;
    title: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    signedBy?: string | null;
    receivedAt?: string | null;
    notes?: string | null;
    uploadedByName?: string | null;
    createdAt: string;
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    totalAmount: number;
    paidAmount: number;
    balanceDue: number;
    currency: string;
    status: string;
  }>;
  expenses: Array<{
    id: string;
    category: string;
    amount: number;
    currency: string;
    expenseDate: string;
    description: string;
  }>;
  gps?: {
    deviceImei: string;
    provider: string;
    lastLat?: number | null;
    lastLng?: number | null;
    lastSpeedKmh?: number | null;
    lastPingAt?: string | null;
  } | null;
  profitability: {
    revenue: number;
    totalExpenses: number;
    netProfit: number;
    marginPct: number;
  };
}

export default function ShipmentDetailPage() {
  const { id } = useParams();
  const { canOperate, canManage } = useAuth();

  const [shipment, setShipment] = useState<ShipmentDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);

  // Modals
  const [trackOpen, setTrackOpen] = useState(false);
  const [docOpen, setDocOpen] = useState(false);
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<{ title: string; url: string; mimeType: string } | null>(null);

  const [vehicles, setVehicles] = useState<Array<{ id: string; registrationNo: string; type: string }>>([]);
  const [drivers, setDrivers] = useState<Array<{ id: string; name: string; phone: string }>>([]);

  const [trackForm, setTrackForm] = useState({
    status: 'IN_TRANSIT',
    location: '',
    city: '',
    country: 'Uganda',
    latitude: '',
    longitude: '',
    notes: '',
    isPublic: true,
  });

  const [docForm, setDocForm] = useState({
    docType: 'POD',
    title: '',
    signedBy: '',
    notes: '',
    file: null as File | null,
  });

  const [dispatchForm, setDispatchForm] = useState({
    vehicleId: '',
    driverId: '',
    waybillNo: '',
    borderPost: '',
    customsStatus: 'NOT_REQUIRED',
    customsReference: '',
    expectedDelivery: '',
    freightAmount: '',
  });

  const [submitting, setSubmitting] = useState(false);

  const loadDetail = async () => {
    if (!id) return;
    try {
      const data = await api.get<ShipmentDetailData>(`/shipments/${id}`);
      setShipment(data);
      setDispatchForm({
        vehicleId: data.vehicleId || '',
        driverId: data.driverId || '',
        waybillNo: data.waybillNo || '',
        borderPost: data.borderPost || '',
        customsStatus: data.customsStatus || 'NOT_REQUIRED',
        customsReference: data.customsReference || '',
        expectedDelivery: data.expectedDelivery ? data.expectedDelivery.slice(0, 10) : '',
        freightAmount: data.freightAmount != null ? String(data.freightAmount) : '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load shipment details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDetail();
  }, [id]);

  // Real-time Socket.io room subscription for live tracking & GPS pings
  useEffect(() => {
    if (!id) return;
    const socket = getRealtimeSocket();
    if (!socket) return;

    const onConnect = () => {
      setLiveConnected(true);
      socket.emit('join_shipment', id);
    };
    const onDisconnect = () => setLiveConnected(false);
    const onTrackingUpdate = () => loadDetail();
    const onShipmentUpdated = () => loadDetail();
    const onGpsUpdate = () => loadDetail();

    if (socket.connected) onConnect();
    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('tracking_update', onTrackingUpdate);
    socket.on('shipment_updated', onShipmentUpdated);
    socket.on('gps_update', onGpsUpdate);

    return () => {
      socket.emit('leave_shipment', id);
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('tracking_update', onTrackingUpdate);
      socket.off('shipment_updated', onShipmentUpdated);
      socket.off('gps_update', onGpsUpdate);
    };
  }, [id]);

  const openDispatchEditor = async () => {
    setDispatchOpen(true);
    try {
      const [fl, dr] = await Promise.all([
        api.get<{ data: Array<{ id: string; registrationNo: string; type: string }> }>('/fleet'),
        api.get<{ data: Array<{ id: string; name: string; phone: string }> }>('/drivers'),
      ]);
      setVehicles(fl.data);
      setDrivers(dr.data);
    } catch {
      // ignore
    }
  };

  const handleTrackingSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.post(`/shipments/${id}/tracking`, {
        ...trackForm,
        latitude: trackForm.latitude ? Number(trackForm.latitude) : null,
        longitude: trackForm.longitude ? Number(trackForm.longitude) : null,
      });
      setTrackOpen(false);
      setTrackForm({
        status: 'IN_TRANSIT',
        location: '',
        city: '',
        country: 'Uganda',
        latitude: '',
        longitude: '',
        notes: '',
        isPublic: true,
      });
      setFeedback('Tracking milestone recorded and broadcast.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record tracking update');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDocUpload = async (e: FormEvent) => {
    e.preventDefault();
    if (!id || !docForm.file) return;
    setSubmitting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', docForm.file);
      fd.append('docType', docForm.docType);
      fd.append('title', docForm.title || docForm.file.name);
      if (docForm.signedBy) fd.append('signedBy', docForm.signedBy);
      if (docForm.notes) fd.append('notes', docForm.notes);

      await api.upload(`/shipments/${id}/documents`, fd);
      setDocOpen(false);
      setDocForm({ docType: 'POD', title: '', signedBy: '', notes: '', file: null });
      setFeedback('Cargo document verified and stored securely.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Document upload failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDispatchUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.put(`/shipments/${id}`, {
        vehicleId: dispatchForm.vehicleId || null,
        driverId: dispatchForm.driverId || null,
        waybillNo: dispatchForm.waybillNo || null,
        borderPost: dispatchForm.borderPost || null,
        customsStatus: dispatchForm.customsStatus,
        customsReference: dispatchForm.customsReference || null,
        expectedDelivery: dispatchForm.expectedDelivery || null,
        freightAmount: dispatchForm.freightAmount ? Number(dispatchForm.freightAmount) : null,
      });
      setDispatchOpen(false);
      setFeedback('Dispatch & customs details updated.');
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save dispatch changes');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreviewDocument = async (doc: ShipmentDetailData['documents'][number]) => {
    if (!id) return;
    try {
      const blob = await api.fetchAuthorizedBlobUrl(`/shipments/${id}/documents/${doc.id}/file`);
      setPreviewDoc({ title: doc.title, url: blob.url, mimeType: blob.mimeType });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to open document');
    }
  };

  const handleDownloadDocument = async (doc: ShipmentDetailData['documents'][number]) => {
    if (!id) return;
    try {
      const blob = await api.fetchAuthorizedBlobUrl(`/shipments/${id}/documents/${doc.id}/file`);
      const a = document.createElement('a');
      a.href = blob.url;
      a.download = doc.originalName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(blob.url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to download document');
    }
  };

  const handleDeleteDocument = async (docId: string) => {
    if (!id) return;
    try {
      await api.delete(`/shipments/${id}/documents/${docId}`);
      await loadDetail();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove document');
    }
  };

  if (loading) {
    return <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />;
  }

  if (!shipment) {
    return <AlertBanner type="error" message={error || 'Shipment not found.'} />;
  }

  const statusMeta = SHIPMENT_STATUS_META[shipment.status] || { label: shipment.status, tone: 'neutral' as const };
  const customsMeta = CUSTOMS_STATUS_META[shipment.customsStatus] || { label: shipment.customsStatus, tone: 'neutral' as const };

  const trail = shipment.trackingEvents
    .filter((ev) => ev.latitude != null && ev.longitude != null)
    .map((ev) => ({
      lat: Number(ev.latitude),
      lng: Number(ev.longitude),
      label: `${SHIPMENT_STATUS_META[ev.status]?.label || ev.status} — ${ev.location}`,
      time: formatDateTimeEAT(ev.recordedAt),
    }));

  if (shipment.gps?.lastLat != null && shipment.gps?.lastLng != null) {
    trail.unshift({
      lat: Number(shipment.gps.lastLat),
      lng: Number(shipment.gps.lastLng),
      label: `GPS Live Ping (${shipment.vehicleReg || shipment.gps.deviceImei}) · ${shipment.gps.lastSpeedKmh ?? 0} km/h`,
      time: formatDateTimeEAT(shipment.gps.lastPingAt),
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/shipments" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
          <ArrowLeft size={15} /> Back to Shipments
        </Link>
        <div className="flex flex-wrap items-center gap-2.5">
          {liveConnected && (
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-medium mr-2">
              <span className="w-2 h-2 rounded-full bg-emerald-600" /> Live Sync Connected
            </span>
          )}
          <Link to={`/track/${shipment.trackingNumber}`}>
            <Button variant="secondary" size="sm">
              <ExternalLink size={14} /> Customer Tracking Link
            </Button>
          </Link>
          {canOperate() && (
            <>
              <Button variant="secondary" size="sm" onClick={openDispatchEditor}>
                <Truck size={14} /> Dispatch &amp; Customs
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setDocOpen(true)}>
                <Upload size={14} /> Upload Document / POD
              </Button>
              <Button size="sm" onClick={() => setTrackOpen(true)}>
                <Navigation size={14} /> Update Status
              </Button>
            </>
          )}
        </div>
      </div>

      {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}
      {feedback && <AlertBanner type="success" message={feedback} onClose={() => setFeedback(null)} />}

      {/* Header Overview */}
      <SectionCard
        title={`${shipment.originCity}, ${shipment.originCountry} → ${shipment.destCity}, ${shipment.destCountry}`}
        subtitle={`Tracking # ${shipment.trackingNumber} · Shipment Ref ${shipment.shipmentNumber} · ${shipment.cargoScope.replace(/_/g, ' ')}`}
        action={<StatusText label={statusMeta.label} tone={statusMeta.tone} />}
      >
        <div className="grid grid-cols-2 md:grid-cols-4 gap-5 text-sm">
          <div>
            <p className="text-xs text-slate-500">Shipper / Client</p>
            <p className="font-medium text-slate-900 mt-0.5">{shipment.shipperName}</p>
            {shipment.shipperPhone && <p className="font-mono text-xs text-slate-500">{shipment.shipperPhone}</p>}
          </div>
          <div>
            <p className="text-xs text-slate-500">Consignee</p>
            <p className="font-medium text-slate-900 mt-0.5">{shipment.consigneeName || '—'}</p>
            {shipment.consigneePhone && <p className="font-mono text-xs text-slate-500">{shipment.consigneePhone}</p>}
          </div>
          <div>
            <p className="text-xs text-slate-500">Assigned Vehicle</p>
            <p className="font-mono font-medium text-slate-900 mt-0.5">{shipment.vehicleReg || 'Unassigned'}</p>
            {shipment.vehicleType && <p className="text-xs text-slate-500">{shipment.vehicleType}</p>}
          </div>
          <div>
            <p className="text-xs text-slate-500">Assigned Driver</p>
            <p className="font-medium text-slate-900 mt-0.5">{shipment.driverName || 'Unassigned'}</p>
            {shipment.driverPhone && <p className="font-mono text-xs text-slate-500">{shipment.driverPhone}</p>}
          </div>

          <div>
            <p className="text-xs text-slate-500">Cargo &amp; Weight</p>
            <p className="font-medium text-slate-900 mt-0.5">
              {shipment.goodsTypeName || 'General Cargo'} · {formatWeight(shipment.weightKg, shipment.weightUnit)}
            </p>
            <p className="text-xs text-slate-500">{shipment.quantity} package(s)</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Waybill / AWB / B/L</p>
            <p className="font-mono font-medium text-slate-900 mt-0.5">{shipment.waybillNo || '—'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Loading / ETA</p>
            <p className="font-mono text-xs text-slate-900 mt-0.5">
              Load: {formatDateEAT(shipment.loadingDate)}
            </p>
            <p className="font-mono text-xs text-slate-500">
              ETA: {formatDateEAT(shipment.expectedDelivery)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Shipment Profitability</p>
            <p className="font-mono font-semibold text-slate-900 mt-0.5">
              {formatMoney(shipment.profitability.netProfit, shipment.currency)}
            </p>
            <p className="font-mono text-xs text-slate-500">
              Rev {formatMoney(shipment.profitability.revenue, shipment.currency)} · Margin {shipment.profitability.marginPct}%
            </p>
          </div>
        </div>

        {/* Customs & Border Status Strip */}
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <div>
              <span className="text-slate-500">Border / Port: </span>
              <span className="font-medium text-slate-900">{shipment.borderPost || 'Not applicable'}</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Customs Status:</span>
              <StatusText label={customsMeta.label} tone={customsMeta.tone} />
            </div>
            {shipment.customsReference && (
              <div>
                <span className="text-slate-500">Clearance Ref: </span>
                <span className="font-mono font-medium text-slate-900">{shipment.customsReference}</span>
              </div>
            )}
          </div>
          <p className="text-[11px] text-slate-500 inline-flex items-center gap-1">
            <ShieldAlert size={12} /> Operational clearance workflow — not directly linked to URA/government APIs.
          </p>
        </div>
      </SectionCard>

      {/* Map + 12-Stage Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        <SectionCard
          title="Corridor & GPS Telemetry"
          subtitle={
            shipment.gps
              ? `Device ${shipment.gps.deviceImei} (${shipment.gps.provider}) · Last ping ${formatDateTimeEAT(shipment.gps.lastPingAt)}`
              : 'Route corridor and logged checkpoint coordinates'
          }
          className="lg:col-span-2"
        >
          <CorridorMap
            points={[]}
            focusOrigin={shipment.originCity}
            focusDest={shipment.destCity}
            trail={trail}
            height={360}
          />
        </SectionCard>

        <SectionCard
          title="Tracking Audit Timeline"
          subtitle="Every status transition records timestamp (EAT), location, responsible staff, and notes"
          className="lg:col-span-3"
        >
          {shipment.trackingEvents.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No tracking updates recorded yet.</p>
          ) : (
            <ol className="space-y-4">
              {shipment.trackingEvents.map((ev, idx) => {
                const evMeta = SHIPMENT_STATUS_META[ev.status] || { label: ev.status, tone: 'neutral' as const };
                return (
                  <li key={ev.id} className="flex gap-3.5">
                    <div className="flex flex-col items-center pt-1">
                      <span className={`w-2.5 h-2.5 rounded-full ${idx === 0 ? 'bg-[#0F2942]' : 'bg-slate-300'}`} />
                      {idx < shipment.trackingEvents.length - 1 && <span className="w-px flex-1 bg-slate-200 my-1" />}
                    </div>
                    <div className="flex-1 pb-2 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <StatusText label={evMeta.label} tone={evMeta.tone} />
                          <span className="text-[11px] text-slate-400">
                            · {ev.isPublic ? 'Customer-visible' : 'Internal only'}
                          </span>
                        </div>
                        <span className="font-mono text-xs text-slate-500">{formatDateTimeEAT(ev.recordedAt)}</span>
                      </div>
                      <p className="text-sm font-medium text-slate-900 mt-1 flex items-center gap-1.5">
                        <MapPin size={13} className="text-slate-400 shrink-0" />
                        <span>
                          {ev.location}
                          {ev.city ? `, ${ev.city}` : ''}
                          {ev.country ? ` (${ev.country})` : ''}
                        </span>
                      </p>
                      {ev.notes && <p className="text-xs text-slate-600 mt-1">{ev.notes}</p>}
                      <p className="text-[11px] text-slate-400 mt-1">
                        Updated by: {ev.recordedByName || 'System Seed'}
                        {ev.latitude != null && ev.longitude != null && (
                          <span className="font-mono ml-2">
                            ({Number(ev.latitude).toFixed(4)}, {Number(ev.longitude).toFixed(4)})
                          </span>
                        )}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </SectionCard>
      </div>

      {/* Cargo Document Vault & PODs */}
      <SectionCard
        title="Cargo Documentation & Proof of Delivery (POD)"
        subtitle="Commercial Invoices, Packing Lists, Cargo Manifests, Bills of Lading, Airway Bills, Customs Entries & Signed PODs"
        noPadding
        action={
          canOperate() && (
            <Button size="sm" variant="secondary" onClick={() => setDocOpen(true)}>
              <Upload size={14} /> Add Document
            </Button>
          )
        }
      >
        {shipment.documents.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No cargo documents or Proof of Delivery uploaded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Document Type</th>
                  <th className="px-4 py-3">Title / File</th>
                  <th className="px-4 py-3">Signed / Notes</th>
                  <th className="px-4 py-3">Uploaded By</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shipment.documents.map((doc) => (
                  <tr key={doc.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 text-xs font-medium text-[#0F2942]">
                      <span className="inline-flex items-center gap-1.5">
                        <FileText size={13} />
                        {DOCUMENT_TYPE_LABELS[doc.docType] || doc.docType}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{doc.title}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {doc.originalName} · {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {doc.signedBy && <p>Signed by: {doc.signedBy}</p>}
                      {doc.notes && <p className="text-slate-500">{doc.notes}</p>}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <p>{doc.uploadedByName || 'Staff'}</p>
                      <p className="font-mono text-[11px] text-slate-400">{formatDateTimeEAT(doc.createdAt)}</p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handlePreviewDocument(doc)}
                          className="p-1.5 text-slate-600 hover:text-[#0F2942]"
                          title="Authorized Preview"
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadDocument(doc)}
                          className="p-1.5 text-slate-600 hover:text-[#0F2942]"
                          title="Download"
                        >
                          <Download size={15} />
                        </button>
                        {canManage() && (
                          <button
                            type="button"
                            onClick={() => handleDeleteDocument(doc.id)}
                            className="p-1.5 text-slate-400 hover:text-red-700"
                            title="Delete"
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Update Tracking Status Modal */}
      <Modal
        open={trackOpen}
        onClose={() => setTrackOpen(false)}
        title="Record Shipment Status Milestone"
        subtitle="Automatically stamps East Africa Time and your user account"
      >
        <form onSubmit={handleTrackingSubmit} className="space-y-4">
          <FormField label="Shipment Status" required>
            <select
              className="bcl-input"
              value={trackForm.status}
              onChange={(e) => setTrackForm((f) => ({ ...f, status: e.target.value }))}
            >
              {ALL_SHIPMENT_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {SHIPMENT_STATUS_META[st].label}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Location / Checkpoint" required>
            <input
              className="bcl-input"
              value={trackForm.location}
              onChange={(e) => setTrackForm((f) => ({ ...f, location: e.target.value }))}
              placeholder="e.g. Malaba One-Stop Border Post, Jinja Weighbridge"
              required
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="City / Town">
              <input
                className="bcl-input"
                value={trackForm.city}
                onChange={(e) => setTrackForm((f) => ({ ...f, city: e.target.value }))}
                placeholder="Kampala"
              />
            </FormField>
            <FormField label="Country">
              <input
                className="bcl-input"
                value={trackForm.country}
                onChange={(e) => setTrackForm((f) => ({ ...f, country: e.target.value }))}
              />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Latitude (optional)">
              <input
                type="number"
                step="any"
                className="bcl-input font-mono"
                value={trackForm.latitude}
                onChange={(e) => setTrackForm((f) => ({ ...f, latitude: e.target.value }))}
                placeholder="0.3136"
              />
            </FormField>
            <FormField label="Longitude (optional)">
              <input
                type="number"
                step="any"
                className="bcl-input font-mono"
                value={trackForm.longitude}
                onChange={(e) => setTrackForm((f) => ({ ...f, longitude: e.target.value }))}
                placeholder="32.5811"
              />
            </FormField>
          </div>
          <FormField label="Notes">
            <textarea
              className="bcl-input"
              rows={2}
              value={trackForm.notes}
              onChange={(e) => setTrackForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Border clearance update, delay reason, or handover remarks..."
            />
          </FormField>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={trackForm.isPublic}
              onChange={(e) => setTrackForm((f) => ({ ...f, isPublic: e.target.checked }))}
            />
            Visible on Public Customer Tracking Portal
          </label>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setTrackOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Record Update'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Upload Document / POD Modal */}
      <Modal
        open={docOpen}
        onClose={() => setDocOpen(false)}
        title="Upload Cargo Document or POD"
        subtitle="Accepted formats: JPEG, PNG, WebP, or PDF (max 10 MB, verified by file signature)"
      >
        <form onSubmit={handleDocUpload} className="space-y-4">
          <FormField label="Document Category" required>
            <select
              className="bcl-input"
              value={docForm.docType}
              onChange={(e) => setDocForm((f) => ({ ...f, docType: e.target.value }))}
            >
              {Object.entries(DOCUMENT_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </FormField>
          <FormField label="Document Title" required>
            <input
              className="bcl-input"
              value={docForm.title}
              onChange={(e) => setDocForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="e.g. Signed Delivery Note — Kampala Depot"
              required
            />
          </FormField>
          <FormField label="File" required>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="bcl-input py-1.5"
              onChange={(e) => setDocForm((f) => ({ ...f, file: e.target.files?.[0] || null }))}
              required
            />
          </FormField>
          {docForm.docType === 'POD' && (
            <FormField label="Received & Signed By">
              <input
                className="bcl-input"
                value={docForm.signedBy}
                onChange={(e) => setDocForm((f) => ({ ...f, signedBy: e.target.value }))}
                placeholder="Recipient full name & stamp reference"
              />
            </FormField>
          )}
          <FormField label="Notes">
            <textarea
              className="bcl-input"
              rows={2}
              value={docForm.notes}
              onChange={(e) => setDocForm((f) => ({ ...f, notes: e.target.value }))}
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setDocOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !docForm.file}>
              {submitting ? 'Uploading...' : 'Upload Securely'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Dispatch & Customs Modal */}
      <Modal
        open={dispatchOpen}
        onClose={() => setDispatchOpen(false)}
        title="Update Dispatch & Customs Clearance"
      >
        <form onSubmit={handleDispatchUpdate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Vehicle">
              <select
                className="bcl-input"
                value={dispatchForm.vehicleId}
                onChange={(e) => setDispatchForm((f) => ({ ...f, vehicleId: e.target.value }))}
              >
                <option value="">Unassigned</option>
                {vehicles.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.registrationNo} ({v.type})
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Driver">
              <select
                className="bcl-input"
                value={dispatchForm.driverId}
                onChange={(e) => setDispatchForm((f) => ({ ...f, driverId: e.target.value }))}
              >
                <option value="">Unassigned</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Waybill / AWB / B/L #">
              <input
                className="bcl-input font-mono"
                value={dispatchForm.waybillNo}
                onChange={(e) => setDispatchForm((f) => ({ ...f, waybillNo: e.target.value }))}
              />
            </FormField>
            <FormField label="Expected Delivery Date">
              <input
                type="date"
                className="bcl-input font-mono"
                value={dispatchForm.expectedDelivery}
                onChange={(e) => setDispatchForm((f) => ({ ...f, expectedDelivery: e.target.value }))}
              />
            </FormField>
            <FormField label="Border Post / Port">
              <input
                className="bcl-input"
                value={dispatchForm.borderPost}
                onChange={(e) => setDispatchForm((f) => ({ ...f, borderPost: e.target.value }))}
              />
            </FormField>
            <FormField label="Customs Processing Status">
              <select
                className="bcl-input"
                value={dispatchForm.customsStatus}
                onChange={(e) => setDispatchForm((f) => ({ ...f, customsStatus: e.target.value }))}
              >
                {Object.entries(CUSTOMS_STATUS_META).map(([k, m]) => (
                  <option key={k} value={k}>
                    {m.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Customs Entry / Clearance Ref">
              <input
                className="bcl-input font-mono"
                value={dispatchForm.customsReference}
                onChange={(e) => setDispatchForm((f) => ({ ...f, customsReference: e.target.value }))}
              />
            </FormField>
            <FormField label={`Freight Amount (${shipment.currency})`}>
              <input
                type="number"
                className="bcl-input font-mono"
                value={dispatchForm.freightAmount}
                onChange={(e) => setDispatchForm((f) => ({ ...f, freightAmount: e.target.value }))}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-3 pt-2 border-t border-slate-200">
            <Button type="button" variant="secondary" onClick={() => setDispatchOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Saving...' : 'Save Dispatch Details'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Authenticated Document Preview Modal */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => {
          if (previewDoc) URL.revokeObjectURL(previewDoc.url);
          setPreviewDoc(null);
        }}
        title={previewDoc?.title || 'Document Preview'}
        wide
      >
        {previewDoc &&
          (previewDoc.mimeType === 'application/pdf' ? (
            <iframe src={previewDoc.url} title={previewDoc.title} className="w-full h-[70vh] border border-slate-200 rounded" />
          ) : (
            <img
              src={previewDoc.url}
              alt={previewDoc.title}
              referrerPolicy="no-referrer"
              className="max-h-[70vh] mx-auto rounded border border-slate-200 object-contain"
            />
          ))}
      </Modal>
    </div>
  );
}
