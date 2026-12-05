import { CheckCircle2, Clock, Download, FileCheck2, FileText, ListChecks, MapPinned, Search, Upload } from 'lucide-react';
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
  SearchBar,
  SectionCard,
  StatusText,
  TabBar,
} from '../components/ui';
import { WorkspaceSwitcher } from '../components/WorkspaceSwitcher';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { CUSTOMS_STATUS_META, DOCUMENT_TYPE_LABELS, formatDate, formatMoney } from '../lib/format';

interface AgencyCase {
  id: string;
  caseNumber: string;
  shipmentId: string;
  trackingNumber: string;
  shipmentNumber: string;
  customerName: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  cargoDescription: string;
  waybillOrBlNo?: string | null;
  clearanceLocation: string;
  borderPostOrPort?: string | null;
  declarationRef?: string | null;
  regimeType: string;
  dutiesTaxesAmount: number;
  clearingFeeAmount: number;
  currency: string;
  convertedTotalUgx: number;
  status: string;
  inspectionRequired: number;
  inspectionNotes?: string | null;
  notes?: string | null;
  submittedAt?: string | null;
  clearedAt?: string | null;
  docCount: number;
}

interface ShipmentDocRow {
  id: string;
  docType: string;
  title: string;
  referenceNo?: string | null;
  originalName: string;
  createdAt: string;
}

const CLEARANCE_STAGES = [
  { key: 'DOCUMENTS_PENDING', label: 'Docs Pending' },
  { key: 'DECLARATION_FILED', label: 'Declared' },
  { key: 'BORDER_PROCESSING', label: 'Border Check' },
  { key: 'CLEARED', label: 'Cleared' },
] as const;

function getStageIndex(status: string): number {
  if (status === 'CLEARED') return 3;
  if (['BORDER_PROCESSING', 'INSPECTION_HOLD', 'DUTIES_ASSESSED', 'DUTIES_SETTLED'].includes(status)) return 2;
  if (status === 'DECLARATION_FILED') return 1;
  return 0;
}

export function ClearingAgencyPortalPage() {
  const { user, branding } = useAuth();
  const navigate = useNavigate();
  const [cases, setCases] = useState<AgencyCase[]>([]);
  const [liveMapPoints, setLiveMapPoints] = useState<MapShipmentPoint[]>([]);
  const [filter, setFilter] = useState<'pending' | 'all' | 'cleared'>('pending');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Edit case modal
  const [editCase, setEditCase] = useState<AgencyCase | null>(null);
  const [uStatus, setUStatus] = useState('DECLARATION_FILED');
  const [uDeclRef, setUDeclRef] = useState('');
  const [uDuties, setUDuties] = useState('0');
  const [uFee, setUFee] = useState('0');
  const [uInspect, setUInspect] = useState(false);
  const [uInspectNotes, setUInspectNotes] = useState('');
  const [uNotes, setUNotes] = useState('');

  // Docs vault & upload modal
  const [docsCase, setDocsCase] = useState<AgencyCase | null>(null);
  const [caseDocs, setCaseDocs] = useState<ShipmentDocRow[]>([]);
  const [docType, setDocType] = useState('CUSTOMS_DECLARATION');
  const [docTitle, setDocTitle] = useState('');
  const [docRef, setDocRef] = useState('');
  const [docFile, setDocFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const refreshAgencyMap = useCallback(async () => {
    try {
      const res = await api.get<{ data: MapShipmentPoint[] }>('/shipments/role-map');
      setLiveMapPoints(res.data || []);
    } catch {
      // Retain the assigned customs-route overview if the map feed is unavailable.
    }
  }, []);

  const loadCases = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get<{ data: AgencyCase[] }>('/customs/cases');
      setCases(res.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load assigned customs cases.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  useEffect(() => {
    void refreshAgencyMap();
    const refresh = window.setInterval(() => void refreshAgencyMap(), 15000);
    return () => window.clearInterval(refresh);
  }, [refreshAgencyMap]);

  const quickAdvanceStatus = async (c: AgencyCase, nextStatus: string) => {
    setError(null);
    try {
      await api.patch(`/customs/cases/${c.id}`, { status: nextStatus });
      setSuccess(`Case ${c.caseNumber} updated to ${nextStatus.replace(/_/g, ' ')}.`);
      await loadCases();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update clearance status.');
    }
  };

  const openEditModal = (c: AgencyCase) => {
    setEditCase(c);
    setUStatus(c.status);
    setUDeclRef(c.declarationRef || '');
    setUDuties(String(c.dutiesTaxesAmount || 0));
    setUFee(String(c.clearingFeeAmount || 0));
    setUInspect(Boolean(c.inspectionRequired));
    setUInspectNotes(c.inspectionNotes || '');
    setUNotes(c.notes || '');
  };

  const handleSaveCase = async (e: FormEvent) => {
    e.preventDefault();
    if (!editCase) return;
    setError(null);
    try {
      await api.patch(`/customs/cases/${editCase.id}`, {
        status: uStatus,
        declarationRef: uDeclRef || null,
        dutiesTaxesAmount: Number(uDuties) || 0,
        clearingFeeAmount: Number(uFee) || 0,
        inspectionRequired: uInspect,
        inspectionNotes: uInspectNotes || null,
        notes: uNotes || null,
      });
      setEditCase(null);
      setSuccess(`Updated clearance details for ${editCase.caseNumber}.`);
      await loadCases();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save clearance details.');
    }
  };

  const openDocsModal = async (c: AgencyCase) => {
    setDocsCase(c);
    setDocTitle('');
    setDocRef(c.declarationRef || '');
    setDocFile(null);
    try {
      const detail = await api.get<{ documents: ShipmentDocRow[] }>(`/shipments/${c.shipmentId}`);
      setCaseDocs(detail.documents || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load shipment documents.');
    }
  };

  const downloadDoc = async (shipmentId: string, docId: string, originalName: string) => {
    try {
      const { url } = await api.fetchAuthorizedBlobUrl(`/shipments/${shipmentId}/documents/${docId}/file`);
      const a = document.createElement('a');
      a.href = url;
      a.download = originalName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to download document.');
    }
  };

  const handleUploadDoc = async (e: FormEvent) => {
    e.preventDefault();
    if (!docsCase || !docFile) return;
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('file', docFile);
      fd.append('docType', docType);
      fd.append('title', docTitle);
      if (docRef) fd.append('referenceNo', docRef);
      fd.append('customsCaseId', docsCase.id);
      fd.append('isCustomerVisible', 'true');
      await api.upload(`/shipments/${docsCase.shipmentId}/documents`, fd);
      setDocTitle('');
      setDocFile(null);
      setSuccess(`Uploaded ${docTitle} for ${docsCase.trackingNumber}.`);
      await openDocsModal(docsCase);
      await loadCases();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Document upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const pendingCount = cases.filter((c) => c.status !== 'CLEARED').length;
  const holdCount = cases.filter((c) => c.status === 'INSPECTION_HOLD').length;
  const clearedCount = cases.filter((c) => c.status === 'CLEARED').length;

  const visibleCases = cases.filter((c) => {
    if (filter === 'pending' && c.status === 'CLEARED') return false;
    if (filter === 'cleared' && c.status !== 'CLEARED') return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        c.trackingNumber.toLowerCase().includes(q) ||
        c.caseNumber.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.clearanceLocation.toLowerCase().includes(q) ||
        (c.declarationRef || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const clearedPct = cases.length > 0 ? Math.round((clearedCount / cases.length) * 100) : 0;
  const mapPoints = liveMapPoints.length ? liveMapPoints : cases.map((c) => ({
    id: c.shipmentId,
    trackingNumber: c.trackingNumber,
    originCity: c.originCity,
    destCity: c.destCity,
    status: c.status,
  }));

  const dockItems = [
    { id: 'pending', label: 'Pending', icon: Clock },
    { id: 'cleared', label: 'Cleared', icon: CheckCircle2 },
    { id: 'all', label: 'All Cases', icon: ListChecks },
  ] as const;

  const greetingName = getGreetingName(user?.clearingAgentName || user?.name, 'Clearing Agency');
  const initials =
    greetingName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'CA';

  return (
    <>
      <PortalShell
        companyName={branding.companyName}
        logoUrl={branding.logoUrl}
        portalLabel="Clearing Agency"
        userName={greetingName}
        items={dockItems}
        activeId={filter}
        onSelect={(id) => setFilter(id as typeof filter)}
        primaryAction={{ label: 'Track', icon: Search, onClick: () => navigate('/track') }}
        workspaceSwitcher={<WorkspaceSwitcher variant="light" />}
      >
        <div className="space-y-4 sm:space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h1 className="dashboard-greeting overflow-visible py-2 font-display text-3xl sm:text-4xl font-bold text-[#0B1A2E] tracking-[-0.03em] leading-[1.5]">
                <span className="block pb-1">{getTimeGreeting()},</span>
                <span className="block break-words pb-1">{greetingName}</span>
              </h1>
              <p className="mt-1.5 text-xs font-medium text-slate-500">Declarations &amp; border release</p>
            </div>
            <Link
              to="/profile"
              title="View Clearing Agency Account"
              aria-label="View Clearing Agency Account"
              className="w-10 h-10 rounded-full bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E] font-display font-bold text-xs flex items-center justify-center shrink-0 mt-1 transition-colors"
            >
              {initials}
            </Link>
          </div>

          <ActionBannerCard
            title="Pending Clearance Queue"
            subtitle={`${pendingCount} case(s) awaiting declaration or release`}
            onClick={() => setFilter('pending')}
            icon={Clock}
          />

          <div className="grid grid-cols-2 gap-3">
            <KpiMetric
              label="Pending Clearance"
              value={pendingCount}
              subtext={`${holdCount} inspection hold(s)`}
              icon={Clock}
              surface="dark"
            />
            <KpiMetric
              label="Cleared Ratio"
              value={`${clearedPct}%`}
              subtext={`${clearedCount} of ${cases.length} released`}
              icon={CheckCircle2}
              tone="success"
              surface="soft"
            />
          </div>

          {(cases.length > 0 || liveMapPoints.length > 0) && (
            <SectionCard
              title="Assigned Customs Corridors"
              subtitle="Live clearance corridors and last recorded positions for assigned shipments"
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
            activeId={filter}
            onChange={setFilter}
            tabs={[
              { id: 'pending', label: 'Pending', icon: Clock, count: pendingCount },
              { id: 'cleared', label: 'Cleared', icon: CheckCircle2, count: clearedCount },
              { id: 'all', label: 'All Cases', icon: ListChecks, count: cases.length },
            ]}
          />

          <AlertBanner type="error" message={error} onClose={() => setError(null)} />
          <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

        <SectionCard
          title="Assigned Customs Cases"
          action={
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search ref or tracking..."
              ariaLabel="Search customs cases by reference or tracking number"
              size="sm"
              className="w-full sm:w-72"
            />
          }
          noPadding
        >
          {loading ? (
            <div className="p-8 text-center text-xs text-slate-500">Loading assigned cases...</div>
          ) : visibleCases.length === 0 ? (
            <EmptyState
              title="No assigned clearance cases"
              description="Customs cases assigned to your agency by Bainz Operations appear here."
            />
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleCases.map((c) => {
                const st = CUSTOMS_STATUS_META[c.status] || { label: c.status, tone: 'neutral' as const };
                const activeStage = getStageIndex(c.status);
                const nextAction =
                  c.status === 'DOCUMENTS_PENDING'
                    ? { status: 'DECLARATION_FILED', label: 'File Declaration' }
                    : c.status === 'DECLARATION_FILED'
                      ? { status: 'BORDER_PROCESSING', label: 'Start Border Check' }
                      : c.status !== 'CLEARED'
                        ? { status: 'CLEARED', label: 'Mark Cleared' }
                        : null;

                return (
                  <div key={c.id} className="p-4 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3 sm:gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-bold text-sm text-[#0B1A2E]">{c.trackingNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{c.caseNumber}</span>
                          <span aria-hidden="true">·</span>
                          <span>{c.clearanceLocation}</span>
                        </div>
                        <p className="text-sm font-semibold text-[#0B1A2E]">
                          {c.customerName} — {c.originCity} → {c.destCity}
                        </p>
                        <p className="text-xs text-slate-600">{c.cargoDescription}</p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 pt-0.5 font-mono">
                          <span>Ref: {c.declarationRef || 'Not filed'}</span>
                          <span aria-hidden="true">·</span>
                          <span>Total: {formatMoney(c.dutiesTaxesAmount + c.clearingFeeAmount, c.currency)}</span>
                        </div>
                      </div>

                      <div className="flex flex-col sm:items-end gap-1.5">
                        <StatusText label={st.label} tone={st.tone} />
                        {c.clearedAt && (
                          <span className="text-[11px] font-mono text-slate-500">Cleared {formatDate(c.clearedAt)}</span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {CLEARANCE_STAGES.map((stage, idx) => {
                        const done = c.status === 'CLEARED' ? true : idx < activeStage;
                        const current = c.status !== 'CLEARED' && idx === activeStage;
                        const holdHere = current && c.status === 'INSPECTION_HOLD';
                        return (
                          <div key={stage.key} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-full ${
                                holdHere
                                  ? 'bg-red-600'
                                  : done
                                    ? 'bg-emerald-600'
                                    : current
                                      ? 'bg-[#0B1A2E]'
                                      : 'bg-slate-200'
                              }`}
                            />
                            <p
                              className={`text-[11px] font-medium leading-snug break-words ${
                                holdHere
                                  ? 'text-red-700'
                                  : done
                                    ? 'text-emerald-700'
                                    : current
                                      ? 'text-[#0B1A2E] font-semibold'
                                      : 'text-slate-400'
                              }`}
                            >
                              {holdHere ? 'Inspection Hold' : stage.label}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" variant="secondary" onClick={() => openDocsModal(c)}>
                          <FileText size={13} /> Docs ({c.docCount})
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => openEditModal(c)}>
                          <FileCheck2 size={13} /> Update Details
                        </Button>
                      </div>

                      {nextAction && (
                        <Button
                          size="sm"
                          variant={nextAction.status === 'CLEARED' ? 'accent' : 'primary'}
                          onClick={() => quickAdvanceStatus(c, nextAction.status)}
                        >
                          {nextAction.status === 'CLEARED' && <CheckCircle2 size={13} />}
                          {nextAction.label}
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
      </PortalShell>

      {/* Update Clearance Details Modal */}
      <Modal
        open={Boolean(editCase)}
        onClose={() => setEditCase(null)}
        title={`Update Clearance · ${editCase?.caseNumber || ''}`}
        subtitle={editCase ? `${editCase.trackingNumber} · ${editCase.clearanceLocation}` : ''}
      >
        <form onSubmit={handleSaveCase} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Clearance Stage">
              <select className="bcl-input" value={uStatus} onChange={(e) => setUStatus(e.target.value)}>
                {Object.entries(CUSTOMS_STATUS_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Declaration Reference">
              <input className="bcl-input font-mono" value={uDeclRef} onChange={(e) => setUDeclRef(e.target.value)} />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label={`Duties & Taxes (${editCase?.currency || 'UGX'})`}>
              <input type="number" step="0.01" className="bcl-input font-mono" value={uDuties} onChange={(e) => setUDuties(e.target.value)} />
            </FormField>
            <FormField label={`Agency Fee (${editCase?.currency || 'UGX'})`}>
              <input type="number" step="0.01" className="bcl-input font-mono" value={uFee} onChange={(e) => setUFee(e.target.value)} />
            </FormField>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input type="checkbox" checked={uInspect} onChange={(e) => setUInspect(e.target.checked)} />
            Physical Customs Inspection Required
          </label>
          {uInspect && (
            <FormField label="Inspection Notes">
              <input className="bcl-input" value={uInspectNotes} onChange={(e) => setUInspectNotes(e.target.value)} />
            </FormField>
          )}
          <FormField label="Clearance Notes">
            <textarea className="bcl-input min-h-[70px]" value={uNotes} onChange={(e) => setUNotes(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditCase(null)}>
              Cancel
            </Button>
            <Button type="submit">Save</Button>
          </div>
        </form>
      </Modal>

      {/* Documents & Upload Modal */}
      <Modal
        open={Boolean(docsCase)}
        onClose={() => setDocsCase(null)}
        title={`Documents · ${docsCase?.trackingNumber || ''}`}
        wide
      >
        {docsCase && (
          <div className="space-y-6">
            <div>
              <p className="text-xs font-semibold text-slate-900 mb-2">Shipment Documents ({caseDocs.length})</p>
              {caseDocs.length === 0 ? (
                <p className="text-xs text-slate-500 p-4 border border-slate-200 rounded-md bg-slate-50">
                  No documents uploaded yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-md">
                  {caseDocs.map((d) => (
                    <div key={d.id} className="p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 break-words">{d.title}</p>
                        <p className="text-slate-500">
                          {DOCUMENT_TYPE_LABELS[d.docType] || d.docType}
                          {d.referenceNo ? ` · Ref ${d.referenceNo}` : ''}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => downloadDoc(docsCase.shipmentId, d.id, d.originalName)}
                      >
                        <Download size={12} /> Download
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleUploadDoc} className="border-t border-slate-200 pt-4 space-y-4">
              <p className="text-xs font-semibold text-slate-900">Upload Customs Document</p>
              <div className="grid sm:grid-cols-2 gap-3">
                <FormField label="Document Type">
                  <select className="bcl-input" value={docType} onChange={(e) => setDocType(e.target.value)}>
                    <option value="CUSTOMS_DECLARATION">Customs Declaration</option>
                    <option value="CUSTOMS_RELEASE">Customs Release Order</option>
                    <option value="PERMIT_LICENCE">Import / Export Permit</option>
                    <option value="CERTIFICATE_OF_ORIGIN">Certificate of Origin</option>
                    <option value="INSPECTION_REPORT">Inspection Report</option>
                    <option value="OTHER">Other Supporting Document</option>
                  </select>
                </FormField>
                <FormField label="Reference Number">
                  <input className="bcl-input font-mono" value={docRef} onChange={(e) => setDocRef(e.target.value)} />
                </FormField>
              </div>
              <FormField label="Title" required>
                <input className="bcl-input" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} required />
              </FormField>
              <FormField label="File (PDF or Image)" required>
                <input
                  type="file"
                  accept=".pdf,image/jpeg,image/png,image/webp"
                  onChange={(e) => setDocFile(e.target.files?.[0] || null)}
                  required
                  className="text-xs"
                />
              </FormField>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setDocsCase(null)}>
                  Close
                </Button>
                <Button type="submit" disabled={uploading}>
                  <Upload size={13} /> {uploading ? 'Uploading...' : 'Upload'}
                </Button>
              </div>
            </form>
          </div>
        )}
      </Modal>
    </>
  );
}
