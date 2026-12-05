import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  LayoutGrid,
  MapPin,
  Package,
  Plus,
  Receipt,
  Truck,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CorridorMap, type MapTrailPoint } from '../components/CorridorMap';
import { SignaturePad } from '../components/SignaturePad';
import {
  AlertBanner,
  Button,
  EmptyState,
  FormField,
  KpiMetric,
  Modal,
  PageHeader,
  SectionCard,
  StatusText,
  TabBar,
} from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError, getRealtimeSocket, openAuthenticatedFile } from '../lib/api';
import {
  CURRENCIES,
  CUSTOMS_STATUS_META,
  DOCUMENT_TYPE_LABELS,
  EXPENSE_CATEGORY_LABELS,
  formatDate,
  formatDateTime,
  formatMoney,
  formatUgx,
  LEG_STATUS_META,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_META,
  SHIPMENT_STATUS_META,
  todayIsoDate,
} from '../lib/format';

type DetailTab = 'overview' | 'timeline' | 'transport' | 'documents' | 'financials' | 'delivery';

interface ShipmentDetailPayload {
  shipment: {
    id: string;
    shipmentNumber: string;
    trackingNumber: string;
    customerId: string;
    customerCode?: string | null;
    customerName: string;
    goodsTypeName: string | null;
    shipmentMode: string;
    cargoScope: string;
    cargoDescription: string;
    packagingInfo: string | null;
    specialInstructions: string | null;
    originCity: string;
    originCountry: string;
    originPortAirport: string | null;
    destCity: string;
    destCountry: string;
    destPortAirport: string | null;
    deliveryAddress: string | null;
    consigneeName: string | null;
    consigneePhone: string | null;
    waybillOrBlNo: string | null;
    weightKg: number | null;
    weightUnit: string;
    volumeCbm: number | null;
    packageCount: number;
    agreedCustomerRevenue?: number | null;
    additionalCharges?: number | null;
    convertedRevenueUgx?: number | null;
    currency: string;
    bookingDate: string;
    deliveryDeadline: string | null;
    actualDelivery: string | null;
    transporterId: string | null;
    transporterName: string | null;
    driverId: string | null;
    driverName: string | null;
    vehicleReg: string | null;
    status: string;
    paymentStatus: string | null;
    notes: string | null;
  };
  customer: {
    id: string;
    customerCode: string | null;
    companyName: string;
    contactPerson: string | null;
    phone: string | null;
    email: string | null;
    address: string | null;
    country: string | null;
  };
  legs: Array<{
    id: string;
    legSequence: number;
    transportMode: string;
    originLocation: string;
    originCountry: string;
    destLocation: string;
    destCountry: string;
    transporterId: string | null;
    transporterName: string | null;
    vehicleId: string | null;
    vehicleReg: string | null;
    driverId: string | null;
    driverName: string | null;
    driverPhone: string | null;
    status: string;
    plannedDeparture: string | null;
    estimatedArrival: string | null;
    actualDeparture: string | null;
    actualArrival: string | null;
  }>;
  customsCases: Array<{
    id: string;
    caseNumber: string;
    clearanceLocation: string;
    borderPostOrPort: string | null;
    declarationRef: string | null;
    clearingAgentId: string | null;
    clearingAgentName: string | null;
    dutiesTaxesAmount: number;
    currency: string;
    status: string;
    notes: string | null;
  }>;
  documents: Array<{
    id: string;
    docType: string;
    title: string;
    referenceNo: string | null;
    originalName: string;
    sizeBytes: number;
    isCustomerVisible: number;
    uploadedByName: string | null;
    createdAt: string;
  }>;
  gpsLocations?: Array<{ latitude: number; longitude: number; recordedAt: string; consentVerified: number; vehicleReg?: string | null }>;
  trackingEvents: Array<{
    id: string;
    previousStatus: string | null;
    status: string;
    location: string;
    isIncident: number;
    notes: string | null;
    recordedByName: string | null;
    recordedAt: string;
    latitude?: number | null;
    longitude?: number | null;
  }>;
  deliveryConfirmations: Array<{
    id: string;
    recipientName: string;
    recipientPhone: string | null;
    recipientIdNumber: string | null;
    deliveryLocation: string | null;
    signatureDataUrl: string | null;
    photoDocumentId?: string | null;
    conditionNotes: string | null;
    confirmedByName: string | null;
    deliveredAt: string;
  }>;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    dueDate: string;
    totalAmount: number;
    paidAmount: number;
    balanceDue: number;
    currency: string;
    status: string;
  }>;
  payments: Array<{
    id: string;
    invoiceNumber: string;
    receiptNumber: string;
    amount: number;
    currency: string;
    paymentMethod: string;
    paymentDate: string;
    referenceNumber?: string | null;
  }>;
  expenses: Array<{
    id: string;
    category: string;
    description: string;
    vendorName?: string | null;
    amount: number;
    currency: string;
    expenseDate: string;
  }>;
  economics: {
    billedRevenueUgx: number;
    agreedRevenueUgx: number;
    cashReceivedUgx: number;
    totalAccruedCostsUgx: number;
    grossContributionAccruedUgx: number;
  } | null;
}

interface TransporterOpt {
  id: string;
  businessName: string;
  verificationStatus: string;
}

interface DriverOpt {
  id: string;
  transporterId: string;
  name: string;
  vehicleId: string | null;
  vehicleReg: string | null;
}

interface VehicleOpt {
  id: string;
  transporterId: string;
  registrationNo: string;
  type: string;
}

const MANUAL_STATUS_OPTIONS = [
  'BOOKING_RECEIVED',
  'CARGO_COLLECTED',
  'IN_TRANSIT',
  'CUSTOMS_PROCESSING',
  'OUT_FOR_DELIVERY',
  'DELAYED',
  'CANCELLED',
] as const;

const SHIPMENT_DOC_TYPES = [
  'BILL_OF_LADING',
  'AIRWAY_BILL',
  'COMMERCIAL_INVOICE',
  'PACKING_LIST',
  'CARGO_MANIFEST',
  'CERTIFICATE_OF_ORIGIN',
  'PERMIT_LICENCE',
  'CUSTOMS_DECLARATION',
  'CUSTOMS_RELEASE',
  'DELIVERY_NOTE',
  'POD',
  'CARGO_PHOTO',
  'OTHER',
] as const;

export function ShipmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user, hasRole } = useAuth();
  const canEditOps = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS');
  const canViewFinance = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE');
  const canManageCustoms = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'CLEARING_AGENT');
  const canUploadDocs = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT', 'TRANSPORTER_ADMIN');
  const canUpdateTimeline = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'CLEARING_AGENT', 'TRANSPORTER_ADMIN');
  const canRecordPod = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN');

  const [detail, setDetail] = useState<ShipmentDetailPayload | null>(null);
  const [tab, setTab] = useState<DetailTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Reference lists for Transport Details tab
  const [transporters, setTransporters] = useState<TransporterOpt[]>([]);
  const [drivers, setDrivers] = useState<DriverOpt[]>([]);
  const [vehicles, setVehicles] = useState<VehicleOpt[]>([]);

  // Status update state (Tracking Timeline tab)
  const [nextStatus, setNextStatus] = useState<string>('IN_TRANSIT');
  const [checkpointLocation, setCheckpointLocation] = useState('');
  const [checkpointNotes, setCheckpointNotes] = useState('');
  const [checkpointIncident, setCheckpointIncident] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);

  // Transport assignment form
  const [assignTransporterId, setAssignTransporterId] = useState('');
  const [assignDriverId, setAssignDriverId] = useState('');
  const [assignVehicleId, setAssignVehicleId] = useState('');
  const [assignVehicleReg, setAssignVehicleReg] = useState('');
  const [assignCost, setAssignCost] = useState('');
  const [assignCurrency, setAssignCurrency] = useState('UGX');
  const [assignNotes, setAssignNotes] = useState('');
  const [savingTransport, setSavingTransport] = useState(false);

  // Document upload form
  const [docType, setDocType] = useState<string>('BILL_OF_LADING');
  const [docTitle, setDocTitle] = useState('');
  const [docRefNo, setDocRefNo] = useState('');
  const [docVisible, setDocVisible] = useState(true);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Customs inline update form
  const [customsEditId, setCustomsEditId] = useState<string | null>(null);
  const [customsStatus, setCustomsStatus] = useState('DOCUMENTS_PENDING');
  const [customsDeclNo, setCustomsDeclNo] = useState('');
  const [customsLocation, setCustomsLocation] = useState('');
  const [customsBorderPost, setCustomsBorderPost] = useState('');
  const [customsDuties, setCustomsDuties] = useState('');
  const [savingCustoms, setSavingCustoms] = useState(false);

  // Direct expense modal (Financial Info tab)
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [expCategory, setExpCategory] = useState('BORDER_FEES');
  const [expDesc, setExpDesc] = useState('');
  const [expPayee, setExpPayee] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCurrency, setExpCurrency] = useState('UGX');
  const [expDate, setExpDate] = useState(todayIsoDate());
  const [savingExpense, setSavingExpense] = useState(false);

  // POD Delivery Confirmation form
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [recipientIdNumber, setRecipientIdNumber] = useState('');
  const [deliveryLocation, setDeliveryLocation] = useState('');
  const [conditionNotes, setConditionNotes] = useState('');
  const [signatureDataUrl, setSignatureDataUrl] = useState<string | null>(null);
  const [podPhotoFile, setPodPhotoFile] = useState<File | null>(null);
  const [submittingPod, setSubmittingPod] = useState(false);

  // Edit Shipment modal
  const [editOpen, setEditOpen] = useState(false);
  const [editCargoDesc, setEditCargoDesc] = useState('');
  const [editPackaging, setEditPackaging] = useState('');
  const [editInstructions, setEditInstructions] = useState('');
  const [editDeadline, setEditDeadline] = useState('');
  const [editFreight, setEditFreight] = useState('');
  const [editAdditional, setEditAdditional] = useState('');
  const [editWaybill, setEditWaybill] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadDetail = useCallback(async (silent = false) => {
    if (!id) return;
    if (!silent) setLoading(true);
    try {
      const res = await api.get<ShipmentDetailPayload>(`/shipments/${id}`);
      setDetail(res);
      if (!silent) {
        setAssignTransporterId(res.shipment.transporterId || '');
        setAssignDriverId(res.shipment.driverId || '');
        setAssignVehicleReg(res.shipment.vehicleReg || '');
        setDeliveryLocation(res.shipment.deliveryAddress || res.shipment.destCity || '');
      }
      if (!silent && res.customsCases[0]) {
        setCustomsEditId(res.customsCases[0].id);
        setCustomsStatus(res.customsCases[0].status);
        setCustomsDeclNo(res.customsCases[0].declarationRef || '');
        setCustomsLocation(res.customsCases[0].clearanceLocation || '');
        setCustomsBorderPost(res.customsCases[0].borderPostOrPort || '');
        setCustomsDuties(String(res.customsCases[0].dutiesTaxesAmount || 0));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load shipment details.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    if (!detail || ['DELIVERED', 'CANCELLED'].includes(detail.shipment.status)) return;
    const refresh = window.setInterval(() => void loadDetail(true), 15000);
    return () => window.clearInterval(refresh);
  }, [detail?.shipment.status, loadDetail]);

  useEffect(() => {
    if (!id) return;
    const socket = getRealtimeSocket();
    if (!socket) return;
    socket.emit('join_shipment', id);
    const onLiveUpdate = (payload?: { shipmentId?: string }) => {
      if (!payload?.shipmentId || payload.shipmentId === id) {
        void loadDetail(true);
      }
    };
    socket.on('shipment_updated', onLiveUpdate);
    socket.on('gps_update', onLiveUpdate);
    socket.on('gps_stopped', onLiveUpdate);
    return () => {
      socket.off('shipment_updated', onLiveUpdate);
      socket.off('gps_update', onLiveUpdate);
      socket.off('gps_stopped', onLiveUpdate);
    };
  }, [id, loadDetail]);

  const mapTrail = useMemo<MapTrailPoint[]>(() => {
    if (!detail) return [];
    const verifiedGps = (detail.gpsLocations || []).filter((g) => g.consentVerified);
    if (verifiedGps.length > 1) {
      return [...verifiedGps].reverse().map((g, i, arr) => ({
        lat: Number(g.latitude),
        lng: Number(g.longitude),
        label: i === arr.length - 1 ? 'Latest driver GPS fix' : 'GPS breadcrumb',
        time: formatDateTime(g.recordedAt),
      }));
    }
    return [...detail.trackingEvents]
      .reverse()
      .filter((ev) => ev.latitude != null && ev.longitude != null)
      .map((ev) => ({
        lat: Number(ev.latitude),
        lng: Number(ev.longitude),
        label: ev.location,
        time: formatDateTime(ev.recordedAt),
      }));
  }, [detail]);

  useEffect(() => {
    if (!canEditOps) return;
    Promise.all([
      api.get<{ data: TransporterOpt[] }>('/transporters?verificationStatus=VERIFIED'),
      api.get<{ data: DriverOpt[] }>('/drivers'),
      api.get<{ data: VehicleOpt[] }>('/vehicles'),
    ])
      .then(([t, d, v]) => {
        setTransporters(t.data || []);
        setDrivers(d.data || []);
        setVehicles(v.data || []);
      })
      .catch(() => {});
  }, [canEditOps]);

  const handleStatusUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError(null);
    setSuccess(null);
    setUpdatingStatus(true);
    try {
      if (nextStatus === 'CANCELLED') {
        await api.patch(`/shipments/${id}/status`, {
          status: 'CANCELLED',
          location: checkpointLocation || 'Bainz Operations Control',
          reason: checkpointNotes.trim() || 'Shipment cancelled by operations.',
        });
      } else {
        await api.post(`/shipments/${id}/tracking`, {
          status: nextStatus,
          location: checkpointLocation.trim(),
          isIncident: checkpointIncident || nextStatus === 'DELAYED',
          notes: checkpointNotes.trim() || undefined,
          isPublic: true,
        });
      }
      setCheckpointLocation('');
      setCheckpointNotes('');
      setCheckpointIncident(false);
      setSuccess('Shipment status & timeline updated.');
      void loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update shipment status.');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSaveTransport = async (e: FormEvent) => {
    e.preventDefault();
    if (!id || !assignTransporterId) return;
    setError(null);
    setSuccess(null);
    setSavingTransport(true);
    try {
      await api.patch(`/shipments/${id}/transport`, {
        transporterId: assignTransporterId,
        driverId: assignDriverId || null,
        vehicleId: assignVehicleId || null,
        vehicleReg: assignVehicleReg || null,
        agreedCost: Number(assignCost || 0),
        currency: assignCurrency,
        notes: assignNotes || null,
      });
      setAssignNotes('');
      setSuccess('Transporter, driver & vehicle assignment saved.');
      void loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to assign transport.');
    } finally {
      setSavingTransport(false);
    }
  };

  const handleLegStatus = async (legId: string, status: string) => {
    if (!id) return;
    setError(null);
    try {
      await api.patch(`/shipments/${id}/legs/${legId}`, { status });
      setSuccess(`Transport leg updated to ${LEG_STATUS_META[status]?.label || status}.`);
      void loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update leg status.');
    }
  };

  const handleUploadDoc = async (e: FormEvent) => {
    e.preventDefault();
    if (!id || !docFile) return;
    setError(null);
    setUploadingDoc(true);
    try {
      const fd = new FormData();
      fd.append('file', docFile);
      fd.append('docType', docType);
      fd.append('title', docTitle.trim() || docFile.name);
      if (docRefNo.trim()) fd.append('referenceNo', docRefNo.trim());
      fd.append('isCustomerVisible', docVisible ? 'true' : 'false');
      await api.upload(`/shipments/${id}/documents`, fd);
      setDocFile(null);
      setDocTitle('');
      setDocRefNo('');
      setSuccess('Document uploaded cleanly.');
      void loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Document upload failed.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const handleToggleDocVisibility = async (docId: string, currentlyVisible: number) => {
    if (!id) return;
    try {
      await api.patch(`/shipments/${id}/documents/${docId}`, { isCustomerVisible: !currentlyVisible });
      void loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update document visibility.');
    }
  };

  const handleSaveCustoms = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setSavingCustoms(true);
    setError(null);
    try {
      if (customsEditId) {
        await api.patch(`/customs/cases/${customsEditId}`, {
          status: customsStatus,
          declarationRef: customsDeclNo || null,
          clearanceLocation: customsLocation || undefined,
          borderPostOrPort: customsBorderPost || null,
          dutiesTaxesAmount: Number(customsDuties || 0),
        });
      } else {
        await api.post('/customs/cases', {
          shipmentId: id,
          clearanceLocation: customsLocation || detail?.shipment.destCity || 'Border Clearance',
          borderPostOrPort: customsBorderPost || null,
          declarationRef: customsDeclNo || null,
          dutiesTaxesAmount: Number(customsDuties || 0),
        });
      }
      setSuccess('Customs clearance details saved.');
      void loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update customs record.');
    } finally {
      setSavingCustoms(false);
    }
  };

  const handleAddExpense = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError(null);
    setSavingExpense(true);
    try {
      await api.post('/finance/expenses', {
        shipmentId: id,
        category: expCategory,
        description: expDesc,
        vendorName: expPayee.trim() || null,
        amount: Number(expAmount),
        currency: expCurrency,
        expenseDate: expDate || todayIsoDate(),
      });
      setExpModalOpen(false);
      setExpDesc('');
      setExpPayee('');
      setExpAmount('');
      setSuccess('Direct shipment cost recorded.');
      void loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record cost.');
    } finally {
      setSavingExpense(false);
    }
  };

  const handleConfirmDelivery = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError(null);
    setSubmittingPod(true);
    try {
      let uploadedPhotoDocId: string | null = null;
      if (podPhotoFile) {
        const fd = new FormData();
        fd.append('file', podPhotoFile);
        fd.append('docType', 'POD');
        fd.append('title', `POD Photo - ${recipientName.trim() || podPhotoFile.name}`);
        fd.append('isCustomerVisible', 'true');
        const uploadedDoc = await api.upload<{ id: string }>(`/shipments/${id}/documents`, fd);
        uploadedPhotoDocId = uploadedDoc.id || null;
      }

      const ownLegId =
        user?.role === 'TRANSPORTER_ADMIN'
          ? detail?.legs.find((l) => l.transporterId === user.transporterId && l.status !== 'COMPLETED')?.id ||
            detail?.legs.find((l) => l.transporterId === user.transporterId)?.id
          : undefined;

      await api.post(`/shipments/${id}/deliver`, {
        shipmentLegId: ownLegId,
        recipientName: recipientName.trim(),
        recipientPhone: recipientPhone.trim() || null,
        recipientIdNumber: recipientIdNumber.trim() || null,
        deliveryLocation: deliveryLocation.trim() || null,
        conditionNotes: conditionNotes.trim() || null,
        signatureDataUrl,
        photoDocumentId: uploadedPhotoDocId,
        markFinalDelivery: canEditOps,
      });
      setRecipientName('');
      setRecipientPhone('');
      setRecipientIdNumber('');
      setConditionNotes('');
      setSignatureDataUrl(null);
      setPodPhotoFile(null);
      setSuccess('Delivery Confirmation (POD) recorded and shipment marked Delivered.');
      void loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record delivery confirmation.');
    } finally {
      setSubmittingPod(false);
    }
  };

  const openEditModal = () => {
    if (!detail) return;
    setEditCargoDesc(detail.shipment.cargoDescription);
    setEditPackaging(detail.shipment.packagingInfo || '');
    setEditInstructions(detail.shipment.specialInstructions || '');
    setEditDeadline(detail.shipment.deliveryDeadline ? detail.shipment.deliveryDeadline.slice(0, 10) : '');
    setEditFreight(String(detail.shipment.agreedCustomerRevenue ?? 0));
    setEditAdditional(String(detail.shipment.additionalCharges ?? 0));
    setEditWaybill(detail.shipment.waybillOrBlNo || '');
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setError(null);
    setSavingEdit(true);
    try {
      await api.put(`/shipments/${id}`, {
        cargoDescription: editCargoDesc,
        packagingInfo: editPackaging || null,
        specialInstructions: editInstructions || null,
        deliveryDeadline: editDeadline || null,
        agreedCustomerRevenue: Number(editFreight || 0),
        additionalCharges: Number(editAdditional || 0),
        waybillOrBlNo: editWaybill || null,
      });
      setEditOpen(false);
      setSuccess('Shipment details updated.');
      void loadDetail();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update shipment.');
    } finally {
      setSavingEdit(false);
    }
  };

  if (loading && !detail) {
    return (
      <div className="py-12 text-center text-sm text-slate-500">Loading shipment details...</div>
    );
  }

  if (!detail) {
    return (
      <div className="space-y-4">
        <Link to="/shipments" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0B1A2E] hover:underline">
          <ArrowLeft size={14} /> Back to Shipments
        </Link>
        <AlertBanner type="error" message={error || 'Shipment not found.'} />
      </div>
    );
  }

  const shp = detail.shipment;
  const statusMeta = SHIPMENT_STATUS_META[shp.status] || { label: shp.status, tone: 'neutral' as const };
  const payMeta = shp.paymentStatus
    ? PAYMENT_STATUS_META[shp.paymentStatus] || { label: shp.paymentStatus, tone: 'neutral' as const }
    : null;

  const filteredDrivers = assignTransporterId ? drivers.filter((d) => d.transporterId === assignTransporterId) : [];
  const filteredVehicles = assignTransporterId ? vehicles.filter((v) => v.transporterId === assignTransporterId) : [];

  return (
    <div className="space-y-5">
      <div>
        <Link
          to="/shipments"
          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-black/[0.06] text-xs font-semibold text-[#0B1A2E] hover:bg-[#E6ECF4] transition-colors"
        >
          <ArrowLeft size={13} /> Back to Shipments
        </Link>
      </div>

      <PageHeader
        title={`${shp.trackingNumber} · ${shp.originCity} → ${shp.destCity}`}
        subtitle={`${shp.shipmentNumber} · ${shp.customerName} · Booked ${formatDate(shp.bookingDate)}`}
        action={
          <div className="flex flex-wrap items-center gap-2.5">
            <StatusText label={statusMeta.label} tone={statusMeta.tone} />
            {canEditOps && (
              <Button variant="secondary" size="sm" onClick={openEditModal}>
                <Edit3 size={14} /> Edit Details
              </Button>
            )}
          </div>
        }
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      {/* 6 Required Shipment Detail Tabs */}
      <TabBar
        activeId={tab}
        onChange={setTab}
        tabs={[
          { id: 'overview', label: 'Overview', icon: LayoutGrid },
          { id: 'timeline', label: 'Tracking Timeline', icon: Clock, count: detail.trackingEvents.length },
          { id: 'transport', label: 'Transport Details', icon: Truck },
          { id: 'documents', label: 'Documents', icon: FileText, count: detail.documents.length },
          { id: 'financials', label: 'Financial Information', icon: CreditCard },
          { id: 'delivery', label: 'Delivery Confirmation', icon: CheckCircle2, count: detail.deliveryConfirmations.length },
        ]}
      />

      {/* 1. OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-4">
          <CorridorMap
            points={[
              {
                id: shp.id,
                trackingNumber: shp.trackingNumber,
                originCity: shp.originCity,
                destCity: shp.destCity,
                shipmentMode: shp.shipmentMode,
                status: shp.status,
                vehicleReg: shp.vehicleReg,
                lat: detail.gpsLocations?.[0]?.consentVerified ? detail.gpsLocations[0].latitude : detail.trackingEvents.find((ev) => ev.latitude != null && ev.longitude != null)?.latitude ?? null,
                lng: detail.gpsLocations?.[0]?.consentVerified ? detail.gpsLocations[0].longitude : detail.trackingEvents.find((ev) => ev.latitude != null && ev.longitude != null)?.longitude ?? null,
                locationSource: detail.gpsLocations?.[0]?.consentVerified ? 'GPS' : detail.trackingEvents.some((ev) => ev.latitude != null && ev.longitude != null) ? 'MILESTONE' : 'ROUTE',
                locationUpdatedAt: detail.gpsLocations?.[0]?.recordedAt || detail.trackingEvents.find((ev) => ev.latitude != null && ev.longitude != null)?.recordedAt || null,
                lastLocation: detail.gpsLocations?.[0]?.consentVerified ? 'Latest driver GPS fix' : detail.trackingEvents.find((ev) => ev.latitude != null && ev.longitude != null)?.location || null,
              },
            ]}
            focusOrigin={shp.originCity}
            focusDest={shp.destCity}
            trail={mapTrail}
            showRoadRoute={shp.shipmentMode === 'ROAD' || shp.shipmentMode === 'MULTIMODAL'}
            height={260}
            mobileHeight={200}
            gestureHandling="greedy"
          />

          <SectionCard noPadding>
            <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
              <div className="p-4 sm:p-5 space-y-4">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#0B1A2E] mb-2.5">Identification &amp; Customer</h3>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div>
                      <dt className="text-slate-500">Shipment Reference</dt>
                      <dd className="font-mono font-bold text-[#0B1A2E] mt-0.5">{shp.shipmentNumber}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Booking Date</dt>
                      <dd className="font-mono text-slate-800 mt-0.5">{formatDate(shp.bookingDate)}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Customer</dt>
                      <dd className="font-semibold text-slate-900 mt-0.5">
                        {detail.customer.companyName}
                        {detail.customer.customerCode ? ` (${detail.customer.customerCode})` : ''}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Contact</dt>
                      <dd className="text-slate-700 mt-0.5">{detail.customer.phone || detail.customer.email || '—'}</dd>
                    </div>
                    {shp.waybillOrBlNo && (
                      <div>
                        <dt className="text-slate-500">Waybill / B/L #</dt>
                        <dd className="font-mono text-slate-800 mt-0.5">{shp.waybillOrBlNo}</dd>
                      </div>
                    )}
                  </dl>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <h3 className="font-display text-sm font-bold text-[#0B1A2E] mb-2.5">Cargo Specifications</h3>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div className="col-span-2">
                      <dt className="text-slate-500">Description</dt>
                      <dd className="font-semibold text-slate-900 mt-0.5">{shp.cargoDescription}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Category</dt>
                      <dd className="text-slate-800 mt-0.5">{shp.goodsTypeName || 'General Cargo'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Quantity &amp; Weight</dt>
                      <dd className="font-mono text-slate-800 mt-0.5">
                        {shp.packageCount} pkg{shp.packageCount === 1 ? '' : 's'}
                        {shp.weightKg ? ` · ${shp.weightKg} ${shp.weightUnit}` : ''}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Packaging</dt>
                      <dd className="text-slate-800 mt-0.5">{shp.packagingInfo || 'Standard'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Special Instructions</dt>
                      <dd className="text-slate-800 mt-0.5">{shp.specialInstructions || 'None'}</dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div className="p-4 sm:p-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <h3 className="font-display text-sm font-bold text-[#0B1A2E]">Transport Summary</h3>
                    <button
                      type="button"
                      onClick={() => setTab('transport')}
                      className="text-xs font-semibold text-[#0B1A2E] hover:underline cursor-pointer"
                    >
                      Manage transport →
                    </button>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div>
                      <dt className="text-slate-500">Method &amp; Scope</dt>
                      <dd className="font-semibold text-slate-900 mt-0.5">{shp.shipmentMode} ({shp.cargoScope.replace(/_/g, ' ')})</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Expected Delivery</dt>
                      <dd className="font-mono text-slate-800 mt-0.5">{formatDate(shp.deliveryDeadline)}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Origin</dt>
                      <dd className="text-slate-800 mt-0.5">{shp.originCity}, {shp.originCountry}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Destination</dt>
                      <dd className="text-slate-800 mt-0.5">{shp.destCity}, {shp.destCountry}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Assigned Transporter</dt>
                      <dd className="font-medium text-slate-900 mt-0.5">{shp.transporterName || 'Not yet assigned'}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Driver &amp; Vehicle</dt>
                      <dd className="text-slate-800 mt-0.5">
                        {shp.driverName || '—'} {shp.vehicleReg ? `(${shp.vehicleReg})` : ''}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="pt-4 border-t border-slate-100">
                  <h3 className="font-display text-sm font-bold text-[#0B1A2E] mb-2.5">Financial &amp; Delivery Summary</h3>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                    <div>
                      <dt className="text-slate-500">Agreed Freight Charge</dt>
                      <dd className="font-mono font-bold text-[#0B1A2E] mt-0.5">
                        {formatMoney(shp.agreedCustomerRevenue || 0, shp.currency)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Additional Charges</dt>
                      <dd className="font-mono text-slate-800 mt-0.5">
                        {formatMoney(shp.additionalCharges || 0, shp.currency)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Payment Status</dt>
                      <dd className="mt-0.5">
                        {payMeta ? <StatusText label={payMeta.label} tone={payMeta.tone} /> : '—'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500">Delivered Date</dt>
                      <dd className="font-mono text-slate-800 mt-0.5">{formatDateTime(shp.actualDelivery)}</dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>
          </SectionCard>
        </div>
      )}

      {/* 2. TRACKING TIMELINE */}
      {tab === 'timeline' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {canUpdateTimeline && (
            <div className="lg:col-span-5">
              <SectionCard title="Update Shipment Status" icon={MapPin} subtitle="Records previous status, new status, user, and location">
                <form onSubmit={handleStatusUpdate} className="space-y-3.5">
                  <FormField label="New Status" required>
                    <select className="bcl-input" value={nextStatus} onChange={(e) => setNextStatus(e.target.value)}>
                      {MANUAL_STATUS_OPTIONS.filter((st) => st !== 'CANCELLED' || canEditOps).map((st) => (
                        <option key={st} value={st}>
                          {SHIPMENT_STATUS_META[st]?.label || st}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField label="Location" required>
                    <input
                      className="bcl-input"
                      value={checkpointLocation}
                      onChange={(e) => setCheckpointLocation(e.target.value)}
                      placeholder="e.g. Malaba OSBP Border Post"
                      required
                    />
                  </FormField>
                  <FormField label="Notes / Reason">
                    <textarea
                      rows={3}
                      className="bcl-input"
                      value={checkpointNotes}
                      onChange={(e) => setCheckpointNotes(e.target.value)}
                      placeholder="Optional checkpoint details or delay reason..."
                    />
                  </FormField>
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      checked={checkpointIncident}
                      onChange={(e) => setCheckpointIncident(e.target.checked)}
                    />
                    <span>Flag as delay / incident alert</span>
                  </label>
                  <Button type="submit" variant="accent" disabled={updatingStatus}>
                    {updatingStatus ? 'Saving...' : 'Save Status Update'}
                  </Button>
                  <p className="text-[11px] text-slate-500">
                    To mark as Delivered, record recipient Proof of Delivery in the Delivery Confirmation tab.
                  </p>
                </form>
              </SectionCard>
            </div>
          )}

          <div className={canUpdateTimeline ? 'lg:col-span-7' : 'lg:col-span-12'}>
            <SectionCard title="Shipment History" icon={Clock} subtitle="Complete chronological audit of every status transition">
              {detail.trackingEvents.length === 0 ? (
                <EmptyState title="No checkpoints recorded" description="Status updates will appear here chronologically." />
              ) : (
                <div className="space-y-3">
                  {detail.trackingEvents.map((ev) => {
                    const prevLabel = ev.previousStatus
                      ? SHIPMENT_STATUS_META[ev.previousStatus]?.label || ev.previousStatus
                      : null;
                    const currMeta = SHIPMENT_STATUS_META[ev.status] || { label: ev.status, tone: 'neutral' as const };
                    return (
                      <div key={ev.id} className="pb-3 border-b border-slate-100 last:border-b-0 last:pb-0">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            {prevLabel && (
                              <span className="text-xs text-slate-500">{prevLabel} →</span>
                            )}
                            <StatusText label={currMeta.label} tone={currMeta.tone} />
                          </div>
                          <span className="font-mono text-xs text-slate-500 tabular-nums">
                            {formatDateTime(ev.recordedAt)}
                          </span>
                        </div>
                        <p className="text-xs font-medium text-slate-800 mt-1">
                          Location: {ev.location}
                          {ev.recordedByName ? ` · Updated by ${ev.recordedByName}` : ''}
                        </p>
                        {ev.notes && <p className="text-xs text-slate-600 mt-0.5">{ev.notes}</p>}
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      {/* 3. TRANSPORT DETAILS */}
      {tab === 'transport' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {canEditOps && (
            <div className="lg:col-span-5">
              <SectionCard title="Assign Transporter & Driver" icon={Truck} subtitle="Only verified active transporters may be assigned">
                <form onSubmit={handleSaveTransport} className="space-y-3.5">
                  <FormField label="Verified Transporter" required>
                    <select
                      className="bcl-input"
                      value={assignTransporterId}
                      onChange={(e) => {
                        setAssignTransporterId(e.target.value);
                        setAssignDriverId('');
                        setAssignVehicleId('');
                      }}
                      required
                    >
                      <option value="">Select transporter...</option>
                      {transporters.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.businessName}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField label="Driver">
                    <select
                      className="bcl-input"
                      value={assignDriverId}
                      disabled={!assignTransporterId}
                      onChange={(e) => {
                        const drvId = e.target.value;
                        setAssignDriverId(drvId);
                        const drv = drivers.find((d) => d.id === drvId);
                        if (drv?.vehicleId) setAssignVehicleId(drv.vehicleId);
                        if (drv?.vehicleReg) setAssignVehicleReg(drv.vehicleReg);
                      }}
                    >
                      <option value="">Select driver (optional)</option>
                      {filteredDrivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} {d.vehicleReg ? `(${d.vehicleReg})` : ''}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <FormField label="Registered Vehicle">
                      <select
                        className="bcl-input"
                        value={assignVehicleId}
                        disabled={!assignTransporterId}
                        onChange={(e) => {
                          setAssignVehicleId(e.target.value);
                          const v = vehicles.find((item) => item.id === e.target.value);
                          if (v) setAssignVehicleReg(v.registrationNo);
                        }}
                      >
                        <option value="">Select vehicle (optional)</option>
                        {filteredVehicles.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.registrationNo} ({v.type})
                          </option>
                        ))}
                      </select>
                    </FormField>
                    <FormField label="Vehicle Registration">
                      <input
                        className="bcl-input font-mono uppercase"
                        value={assignVehicleReg}
                        onChange={(e) => setAssignVehicleReg(e.target.value)}
                        placeholder="e.g. UBH 412K"
                      />
                    </FormField>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <FormField label="Agreed Transport Cost">
                      <input
                        type="number"
                        min={0}
                        className="bcl-input font-mono"
                        value={assignCost}
                        onChange={(e) => setAssignCost(e.target.value)}
                        placeholder="Optional"
                      />
                    </FormField>
                    <FormField label="Currency">
                      <select className="bcl-input" value={assignCurrency} onChange={(e) => setAssignCurrency(e.target.value)}>
                        {CURRENCIES.map((c) => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </FormField>
                  </div>
                  <FormField label="Dispatch Instructions">
                    <input
                      className="bcl-input"
                      value={assignNotes}
                      onChange={(e) => setAssignNotes(e.target.value)}
                      placeholder="Pickup gate or driver instructions"
                    />
                  </FormField>
                  <Button type="submit" variant="accent" disabled={savingTransport}>
                    <Truck size={15} />
                    <span>{savingTransport ? 'Assigning...' : 'Save Transport Assignment'}</span>
                  </Button>
                </form>
              </SectionCard>
            </div>
          )}

          <div className={canEditOps ? 'lg:col-span-7' : 'lg:col-span-12'}>
            <SectionCard title="Transport Stages" icon={MapPin} subtitle="Track collection, transit, and arrival status" noPadding>
              {detail.legs.length === 0 ? (
                <EmptyState title="No transport stages" description="Assign a transporter to initialize transport stages." />
              ) : (
                <div className="divide-y divide-slate-100">
                  {detail.legs.map((leg) => {
                    const lm = LEG_STATUS_META[leg.status] || { label: leg.status, tone: 'neutral' as const };
                    return (
                      <div key={leg.id} className="p-4 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-xs font-bold text-[#0B1A2E]">
                              Stage {leg.legSequence} · {leg.transportMode}
                            </p>
                            <p className="text-xs text-slate-600 mt-0.5">
                              {leg.originLocation}, {leg.originCountry} → {leg.destLocation}, {leg.destCountry}
                            </p>
                          </div>
                          <StatusText label={lm.label} tone={lm.tone} />
                        </div>
                        <div className="grid sm:grid-cols-3 gap-2 text-xs text-slate-600">
                          <div>
                            <span className="text-slate-400 block">Transporter</span>
                            <span className="font-medium text-slate-800">{leg.transporterName || 'Unassigned'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Driver</span>
                            <span className="font-medium text-slate-800">{leg.driverName || 'Unassigned'}</span>
                          </div>
                          <div>
                            <span className="text-slate-400 block">Vehicle</span>
                            <span className="font-mono text-slate-800">{leg.vehicleReg || shp.vehicleReg || '—'}</span>
                          </div>
                        </div>
                        {(canEditOps || (user?.role === 'TRANSPORTER_ADMIN' && leg.transporterId === user.transporterId)) &&
                          leg.status !== 'COMPLETED' && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {leg.status !== 'COLLECTED' && (
                              <Button size="sm" variant="secondary" onClick={() => handleLegStatus(leg.id, 'COLLECTED')}>
                                Mark Collected
                              </Button>
                            )}
                            {leg.status !== 'IN_TRANSIT' && (
                              <Button size="sm" variant="secondary" onClick={() => handleLegStatus(leg.id, 'IN_TRANSIT')}>
                                Mark In Transit
                              </Button>
                            )}
                            {leg.status !== 'ARRIVED' && (
                              <Button size="sm" variant="secondary" onClick={() => handleLegStatus(leg.id, 'ARRIVED')}>
                                Mark Arrived
                              </Button>
                            )}
                            {leg.status !== 'DELAYED' && (
                              <Button size="sm" variant="soft" onClick={() => handleLegStatus(leg.id, 'DELAYED')}>
                                Flag Delayed
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      {/* 4. DOCUMENTS (INCLUDES CUSTOMS CLEARANCE) */}
      {tab === 'documents' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {canUploadDocs && (
              <div className="lg:col-span-5">
                <SectionCard title="Upload Shipment Document" icon={Upload} subtitle="PDF, JPEG, PNG, or WebP up to 15 MB">
                  <form onSubmit={handleUploadDoc} className="space-y-3.5">
                    <FormField label="Document Type" required>
                      <select className="bcl-input" value={docType} onChange={(e) => setDocType(e.target.value)}>
                        {SHIPMENT_DOC_TYPES.map((dt) => (
                          <option key={dt} value={dt}>
                            {DOCUMENT_TYPE_LABELS[dt] || dt}
                          </option>
                        ))}
                      </select>
                    </FormField>
                    <FormField label="Document Title" required>
                      <input
                        className="bcl-input"
                        value={docTitle}
                        onChange={(e) => setDocTitle(e.target.value)}
                        placeholder="e.g. Mombasa Bill of Lading"
                        required
                      />
                    </FormField>
                    <FormField label="Reference Number">
                      <input
                        className="bcl-input font-mono"
                        value={docRefNo}
                        onChange={(e) => setDocRefNo(e.target.value)}
                        placeholder="Optional document reference"
                      />
                    </FormField>
                    <FormField label="Select File" required>
                      <input
                        type="file"
                        accept=".pdf,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                        className="block w-full text-xs text-slate-600"
                        required
                      />
                    </FormField>
                    <label className="flex items-center gap-2 text-xs text-slate-700">
                      <input type="checkbox" checked={docVisible} onChange={(e) => setDocVisible(e.target.checked)} />
                      <span>Visible in customer portal</span>
                    </label>
                    <Button type="submit" variant="accent" disabled={uploadingDoc || !docFile}>
                      <Upload size={14} />
                      <span>{uploadingDoc ? 'Uploading...' : 'Upload Document'}</span>
                    </Button>
                  </form>
                </SectionCard>
              </div>
            )}

            <div className={canUploadDocs ? 'lg:col-span-7' : 'lg:col-span-12'}>
              <SectionCard title="Shipment Documents" icon={FileText} subtitle="Download shipping, customs, and delivery files">
                {detail.documents.length === 0 ? (
                  <EmptyState
                    title="No documents uploaded yet"
                    description="Upload Bills of Lading, Air Waybills, Packing Lists, or Customs Release documents."
                  />
                ) : (
                  <div className="divide-y divide-slate-100">
                    {detail.documents.map((doc) => (
                      <div key={doc.id} className="py-3 first:pt-0 last:pb-0 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-start gap-2">
                            <FileText size={15} className="text-[#0B1A2E] shrink-0 mt-0.5" />
                            <p className="text-xs font-semibold text-[#0B1A2E] break-words">{doc.title}</p>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {DOCUMENT_TYPE_LABELS[doc.docType] || doc.docType}
                            {doc.referenceNo ? ` · Ref: ${doc.referenceNo}` : ''}
                            {' · '}
                            {formatDate(doc.createdAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {canEditOps && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleToggleDocVisibility(doc.id, doc.isCustomerVisible)}
                              title={doc.isCustomerVisible ? 'Visible to customer' : 'Internal only'}
                            >
                              {doc.isCustomerVisible ? <Eye size={14} /> : <EyeOff size={14} />}
                              <span>{doc.isCustomerVisible ? 'Customer Visible' : 'Internal'}</span>
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openAuthenticatedFile(`/api/shipments/${shp.id}/documents/${doc.id}/file`)}
                          >
                            <Download size={13} /> Open
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          </div>

          {/* Inline Customs Clearance Section */}
          <SectionCard title="Customs Documentation & Border Clearance" icon={FileText} subtitle="Manage customs declaration status and duties for this shipment">
            <form onSubmit={handleSaveCustoms} className="grid sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
              <FormField label="Clearance Location">
                <input
                  className="bcl-input"
                  value={customsLocation}
                  onChange={(e) => setCustomsLocation(e.target.value)}
                  placeholder="e.g. Malaba OSBP"
                />
              </FormField>
              <FormField label="Border Post / Port">
                <input
                  className="bcl-input"
                  value={customsBorderPost}
                  onChange={(e) => setCustomsBorderPost(e.target.value)}
                  placeholder="e.g. Entebbe / Malaba"
                />
              </FormField>
              <FormField label="Declaration #">
                <input
                  className="bcl-input font-mono"
                  value={customsDeclNo}
                  onChange={(e) => setCustomsDeclNo(e.target.value)}
                  placeholder="e.g. URA-C-48921"
                />
              </FormField>
              <FormField label="Assessed Duties (UGX)">
                <input
                  type="number"
                  min={0}
                  className="bcl-input font-mono"
                  value={customsDuties}
                  onChange={(e) => setCustomsDuties(e.target.value)}
                />
              </FormField>
              <FormField label="Customs Status">
                <select className="bcl-input" value={customsStatus} onChange={(e) => setCustomsStatus(e.target.value)}>
                  {Object.entries(CUSTOMS_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </FormField>
              <div>
                <Button type="submit" disabled={savingCustoms || !canManageCustoms} className="w-full">
                  {savingCustoms ? 'Saving...' : customsEditId ? 'Update Customs' : 'Create Customs Case'}
                </Button>
              </div>
            </form>
          </SectionCard>
        </div>
      )}

      {/* 5. FINANCIAL INFORMATION */}
      {tab === 'financials' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiMetric
              label="Agreed Freight Charge"
              value={formatMoney(shp.agreedCustomerRevenue || 0, shp.currency)}
              icon={Package}
              surface="light"
            />
            <KpiMetric
              label="Additional Charges"
              value={formatMoney(shp.additionalCharges || 0, shp.currency)}
              icon={Plus}
              surface="soft"
            />
            <KpiMetric
              label="Total Billed (UGX Eq.)"
              value={formatUgx(detail.economics?.billedRevenueUgx || shp.convertedRevenueUgx || 0)}
              icon={Receipt}
              surface="dark"
            />
            <div className="rounded-[24px] bg-white border border-black/[0.05] px-4 py-3.5 sm:px-5 sm:py-4 flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-medium text-slate-600">Payment Status</p>
                <div className="mt-2">
                  {payMeta ? <StatusText label={payMeta.label} tone={payMeta.tone} /> : <span className="text-xs text-slate-500">—</span>}
                </div>
              </div>
              <span className="w-8 h-8 rounded-full bg-[#E6ECF4] text-[#0B1A2E] flex items-center justify-center shrink-0">
                <CreditCard size={15} aria-hidden="true" />
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <SectionCard
              title="Invoices & Payment Receipts"
              icon={Receipt}
              noPadding
              action={
                <Link to="/finance">
                  <Button size="sm" variant="secondary">Manage in Quotations &amp; Invoices</Button>
                </Link>
              }
            >
              {detail.invoices.length === 0 ? (
                <EmptyState
                  title="No invoice issued yet"
                  description="Issue a customer invoice from Quotations & Invoices."
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {detail.invoices.map((inv) => (
                    <div key={inv.id} className="px-4 py-3 flex items-center justify-between gap-3 text-xs">
                      <div>
                        <p className="font-mono font-bold text-[#0B1A2E]">{inv.invoiceNumber}</p>
                        <p className="text-slate-500">Due {formatDate(inv.dueDate)}</p>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <p className="font-bold text-[#0B1A2E]">{formatMoney(inv.totalAmount, inv.currency)}</p>
                        <p className="text-slate-500">Balance: {formatMoney(inv.balanceDue, inv.currency)}</p>
                      </div>
                    </div>
                  ))}
                  {detail.payments.length > 0 && (
                    <div className="px-4 py-3 space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Payment Receipts</p>
                      {detail.payments.map((p) => (
                        <div key={p.id} className="flex items-center justify-between text-xs">
                          <span>
                            <span className="font-mono font-semibold">{p.receiptNumber}</span> · {PAYMENT_METHOD_LABELS[p.paymentMethod] || p.paymentMethod}
                          </span>
                          <span className="font-mono tabular-nums text-emerald-700 font-semibold">
                            {formatMoney(p.amount, p.currency)} ({formatDate(p.paymentDate)})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </SectionCard>

            <SectionCard
              title="Direct Shipment Expenses"
              icon={CreditCard}
              noPadding
              action={
                canViewFinance && (
                  <Button size="sm" variant="soft" onClick={() => setExpModalOpen(true)}>
                    <Plus size={14} /> Record Cost
                  </Button>
                )
              }
            >
              {detail.expenses.length === 0 ? (
                <EmptyState title="No direct expenses logged" description="Record customs fees, border tolls, or port handling charges." />
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {detail.expenses.map((ex) => (
                    <div key={ex.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">{ex.description}</p>
                        <p className="text-slate-500">
                          {EXPENSE_CATEGORY_LABELS[ex.category] || ex.category}
                          {ex.vendorName ? ` · ${ex.vendorName}` : ''} · {formatDate(ex.expenseDate)}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-[#0B1A2E]">
                        {formatMoney(ex.amount, ex.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      {/* 6. DELIVERY CONFIRMATION */}
      {tab === 'delivery' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {canRecordPod && (
            <div className="lg:col-span-6">
              <SectionCard title="Record Proof of Delivery (POD)" icon={CheckCircle2} subtitle="Completing POD marks this shipment as Delivered">
                <form onSubmit={handleConfirmDelivery} className="space-y-3.5">
                  <div className="grid sm:grid-cols-2 gap-3">
                    <FormField label="Recipient Name" required>
                      <input
                        className="bcl-input"
                        value={recipientName}
                        onChange={(e) => setRecipientName(e.target.value)}
                        placeholder="Full name of person receiving cargo"
                        required
                      />
                    </FormField>
                    <FormField label="Recipient Phone">
                      <input
                        className="bcl-input font-mono"
                        value={recipientPhone}
                        onChange={(e) => setRecipientPhone(e.target.value)}
                        placeholder="+256..."
                      />
                    </FormField>
                  </div>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <FormField label="Delivery Location" required>
                      <input
                        className="bcl-input"
                        value={deliveryLocation}
                        onChange={(e) => setDeliveryLocation(e.target.value)}
                        required
                      />
                    </FormField>
                    <FormField label="Recipient ID / Badge">
                      <input
                        className="bcl-input font-mono"
                        value={recipientIdNumber}
                        onChange={(e) => setRecipientIdNumber(e.target.value)}
                        placeholder="Optional ID number"
                      />
                    </FormField>
                  </div>
                  <FormField label="Cargo Condition Notes">
                    <textarea
                      rows={2}
                      className="bcl-input"
                      value={conditionNotes}
                      onChange={(e) => setConditionNotes(e.target.value)}
                      placeholder="All seals intact, zero damaged cartons..."
                    />
                  </FormField>
                  <FormField label="Delivery / POD Photo or Scan (Optional)">
                    <input
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp"
                      onChange={(e) => setPodPhotoFile(e.target.files?.[0] || null)}
                      className="block w-full text-xs text-slate-600"
                    />
                  </FormField>
                  <FormField label="Recipient Signature">
                    <SignaturePad onChange={setSignatureDataUrl} />
                  </FormField>
                  <Button type="submit" variant="accent" disabled={submittingPod}>
                    <CheckCircle2 size={15} />
                    <span>{submittingPod ? 'Recording POD...' : 'Confirm Delivery & Mark Delivered'}</span>
                  </Button>
                </form>
              </SectionCard>
            </div>
          )}

          <div className={canRecordPod ? 'lg:col-span-6' : 'lg:col-span-12'}>
            <SectionCard title="Recorded Delivery Confirmations" icon={CheckCircle2} noPadding>
              {detail.deliveryConfirmations.length === 0 ? (
                <EmptyState
                  title="No delivery confirmation recorded yet"
                  description="Once the cargo arrives, capture the recipient’s details and signature here."
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {detail.deliveryConfirmations.map((pod) => (
                    <div key={pod.id} className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <StatusText label="Delivered & Confirmed" tone="success" />
                        <span className="font-mono text-xs text-slate-500 tabular-nums">
                          {formatDateTime(pod.deliveredAt)}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-[#0B1A2E]">
                        Received by {pod.recipientName}
                        {pod.recipientPhone ? ` (${pod.recipientPhone})` : ''}
                      </p>
                      <p className="text-xs text-slate-600">
                        Location: {pod.deliveryLocation || shp.destCity}
                        {pod.confirmedByName ? ` · Recorded by ${pod.confirmedByName}` : ''}
                      </p>
                      {pod.conditionNotes && <p className="text-xs text-slate-700">{pod.conditionNotes}</p>}
                      <div className="flex flex-wrap items-center gap-2">
                        {pod.photoDocumentId && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => openAuthenticatedFile(`/api/shipments/${shp.id}/documents/${pod.photoDocumentId}/file`)}
                          >
                            <Download size={13} /> Open POD Photo
                          </Button>
                        )}
                      </div>
                      {pod.signatureDataUrl && (
                        <div className="bg-slate-50 rounded-xl p-2 border border-slate-200 w-fit">
                          <img src={pod.signatureDataUrl} alt={`Signature of ${pod.recipientName}`} className="max-h-24 object-contain" />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      )}

      {/* Edit Shipment Modal */}
      <Modal open={editOpen} onClose={() => setEditOpen(false)} title="Edit Shipment Details">
        <form onSubmit={handleSaveEdit} className="space-y-3.5">
          <FormField label="Cargo Description" required>
            <input className="bcl-input" value={editCargoDesc} onChange={(e) => setEditCargoDesc(e.target.value)} required />
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Waybill / B/L #">
              <input className="bcl-input font-mono" value={editWaybill} onChange={(e) => setEditWaybill(e.target.value)} />
            </FormField>
            <FormField label="Expected Delivery Date">
              <input type="date" className="bcl-input font-mono" value={editDeadline} onChange={(e) => setEditDeadline(e.target.value)} />
            </FormField>
          </div>
          <FormField label="Packaging Information">
            <input className="bcl-input" value={editPackaging} onChange={(e) => setEditPackaging(e.target.value)} />
          </FormField>
          <FormField label="Special Handling Instructions">
            <input className="bcl-input" value={editInstructions} onChange={(e) => setEditInstructions(e.target.value)} />
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label={`Agreed Freight (${shp.currency})`}>
              <input type="number" min={0} step="0.01" className="bcl-input font-mono" value={editFreight} onChange={(e) => setEditFreight(e.target.value)} />
            </FormField>
            <FormField label={`Additional Charges (${shp.currency})`}>
              <input type="number" min={0} step="0.01" className="bcl-input font-mono" value={editAdditional} onChange={(e) => setEditAdditional(e.target.value)} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={savingEdit}>{savingEdit ? 'Saving...' : 'Save Changes'}</Button>
          </div>
        </form>
      </Modal>

      {/* Record Direct Cost Modal */}
      <Modal open={expModalOpen} onClose={() => setExpModalOpen(false)} title="Record Direct Shipment Cost">
        <form onSubmit={handleAddExpense} className="space-y-3.5">
          <FormField label="Cost Category">
            <select className="bcl-input" value={expCategory} onChange={(e) => setExpCategory(e.target.value)}>
              {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Description" required>
            <input className="bcl-input" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} required />
          </FormField>
          <FormField label="Payee / Authority" required>
            <input className="bcl-input" value={expPayee} onChange={(e) => setExpPayee(e.target.value)} required />
          </FormField>
          <div className="grid sm:grid-cols-3 gap-3">
            <FormField label="Amount" required>
              <input type="number" min="0.01" step="0.01" className="bcl-input font-mono" value={expAmount} onChange={(e) => setExpAmount(e.target.value)} required />
            </FormField>
            <FormField label="Currency">
              <select className="bcl-input" value={expCurrency} onChange={(e) => setExpCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="Expense Date" required>
              <input type="date" className="bcl-input font-mono" value={expDate} onChange={(e) => setExpDate(e.target.value)} required />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setExpModalOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={savingExpense}>{savingExpense ? 'Saving...' : 'Save Cost'}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
