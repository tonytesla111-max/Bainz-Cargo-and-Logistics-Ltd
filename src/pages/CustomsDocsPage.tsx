import { AlertTriangle, FileCheck2, Plus, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PiloTabHero } from '../components/PiloTabHero';
import { AlertBanner, Button, EmptyState, FormField, Modal, SectionCard, StatusText } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { api, ApiError } from '../lib/api';
import { useRegisterTabCreateAction } from '../lib/tabAction';
import { CURRENCIES, CUSTOMS_STATUS_META, formatDate, formatMoney, formatUgx } from '../lib/format';

interface CustomsCase {
  id: string;
  caseNumber: string;
  shipmentId: string;
  trackingNumber: string;
  customerName: string;
  originCity: string;
  destCity: string;
  clearingAgentId?: string | null;
  clearingAgentName?: string | null;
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
  docCount: number;
}

interface ClearingAgent {
  id: string;
  companyName: string;
  contactPerson: string;
  phone: string;
  email?: string | null;
  licenceNumber?: string | null;
  borderPosts?: string | null;
  portsAirports?: string | null;
  activeCases: number;
}

interface ExpiryAlerts {
  shipmentDocuments: Array<{ id: string; title: string; docType: string; expiryDate: string; trackingNumber: string; shipmentId: string }>;
  transporterDocuments: Array<{ id: string; title: string; docType: string; expiryDate: string; entityName: string }>;
  vehicles: Array<{ id: string; registrationNo: string; transporterName: string; insuranceExpiry?: string; fitnessExpiry?: string; comesaPermitExpiry?: string }>;
}

interface ShipmentOpt {
  id: string;
  trackingNumber: string;
  originCity: string;
  destCity: string;
  customerName: string;
}

export function CustomsDocsPage() {
  const { hasRole } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const canEdit = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'CLEARING_AGENT');
  const isInternal = hasRole('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE');

  const [cases, setCases] = useState<CustomsCase[]>([]);
  const [agents, setAgents] = useState<ClearingAgent[]>([]);
  const [alerts, setAlerts] = useState<ExpiryAlerts>({ shipmentDocuments: [], transporterDocuments: [], vehicles: [] });
  const [shipments, setShipments] = useState<ShipmentOpt[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [newCaseOpen, setNewCaseOpen] = useState(false);
  const [editCase, setEditCase] = useState<CustomsCase | null>(null);
  const [newAgentOpen, setNewAgentOpen] = useState(false);

  // Create case state
  const [cShipmentId, setCShipmentId] = useState('');
  const [cAgentId, setCAgentId] = useState('');
  const [cLocation, setCLocation] = useState('Malaba OSBP');
  const [cBorder, setCBorder] = useState('Malaba Border Station');
  const [cDeclRef, setCDeclRef] = useState('');
  const [cRegime, setCRegime] = useState('IMPORT');
  const [cDuties, setCDuties] = useState('0');
  const [cFee, setCFee] = useState('650000');
  const [cCurrency, setCCurrency] = useState('UGX');
  const [cFx, setCFx] = useState('1');

  // Edit case state
  const [uStatus, setUStatus] = useState('DECLARATION_FILED');
  const [uDeclRef, setUDeclRef] = useState('');
  const [uDuties, setUDuties] = useState('0');
  const [uFee, setUFee] = useState('0');
  const [uInspect, setUInspect] = useState(false);
  const [uNotes, setUNotes] = useState('');

  // Create agent state
  const [aName, setAName] = useState('');
  const [aContact, setAContact] = useState('');
  const [aPhone, setAPhone] = useState('+256');
  const [aEmail, setAEmail] = useState('');
  const [aLic, setALic] = useState('');
  const [aLocs, setALocs] = useState('Entebbe Airport, Malaba OSBP, Kampala ICD');

  const loadAll = useCallback(async () => {
    try {
      const [cRes, aRes, sRes] = await Promise.all([
        api.get<{ data: CustomsCase[]; expiryAlerts: ExpiryAlerts }>('/customs/cases'),
        api.get<{ data: ClearingAgent[] }>('/clearing-agents'),
        api.get<{ data: ShipmentOpt[] }>('/shipments'),
      ]);
      setCases(cRes.data || []);
      setAlerts(cRes.expiryAlerts || { shipmentDocuments: [], transporterDocuments: [], vehicles: [] });
      setAgents(aRes.data || []);
      setShipments(sRes.data || []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load customs workspace.');
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (canEdit && searchParams.get('new') === 'case') {
      if (shipments[0]?.id && !cShipmentId) setCShipmentId(shipments[0].id);
      if (agents[0]?.id && !cAgentId) setCAgentId(agents[0].id);
      setNewCaseOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
  }, [agents, cAgentId, cShipmentId, canEdit, searchParams, setSearchParams, shipments]);

  useRegisterTabCreateAction(
    canEdit
      ? {
          label: 'Customs Case',
          onTrigger: () => {
            if (shipments[0]?.id && !cShipmentId) setCShipmentId(shipments[0].id);
            if (agents[0]?.id && !cAgentId) setCAgentId(agents[0].id);
            setNewCaseOpen(true);
          },
        }
      : null,
    [canEdit, shipments, agents, cShipmentId, cAgentId]
  );

  const handleCreateCase = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/customs/cases', {
        shipmentId: cShipmentId,
        clearingAgentId: cAgentId || null,
        clearanceLocation: cLocation,
        borderPostOrPort: cBorder || null,
        declarationRef: cDeclRef || null,
        regimeType: cRegime,
        dutiesTaxesAmount: Number(cDuties) || 0,
        clearingFeeAmount: Number(cFee) || 0,
        currency: cCurrency,
        exchangeRate: cCurrency === 'UGX' ? 1 : Number(cFx) || 1,
      });
      setNewCaseOpen(false);
      setCDeclRef('');
      setSuccess('Customs clearance case opened and accrued fees recorded.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create customs case.');
    }
  };

  const handleUpdateCase = async (e: FormEvent) => {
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
        inspectionNotes: uNotes || null,
      });
      setEditCase(null);
      setSuccess(`Customs case ${editCase.caseNumber} updated to ${uStatus.replace(/_/g, ' ')}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update customs case.');
    }
  };

  const handleCreateAgent = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/clearing-agents', {
        companyName: aName,
        contactPerson: aContact,
        phone: aPhone,
        email: aEmail || null,
        licenceNumber: aLic || null,
        borderPosts: aLocs || null,
      });
      setNewAgentOpen(false);
      setAName('');
      setAContact('');
      setSuccess('Clearing agent partner registered.');
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to register clearing agent.');
    }
  };

  const totalAlerts = alerts.shipmentDocuments.length + alerts.transporterDocuments.length + alerts.vehicles.length;
  const pendingCases = cases.filter((c) => c.status !== 'CLEARED').length;
  const clearedCases = cases.filter((c) => c.status === 'CLEARED').length;
  const clearancePct = cases.length > 0 ? Math.round((clearedCases / cases.length) * 100) : 0;

  return (
    <div className="space-y-4">
      <PiloTabHero
        title="Customs & Compliance"
        subtitle="Clearing agents, border declarations, duties & permit alerts"
        primaryAction={
          canEdit
            ? {
                title: 'Open Customs Case',
                subtitle: 'Assign broker, declaration ref & duties assessment',
                onClick: () => {
                  setCShipmentId(shipments[0]?.id || '');
                  setCAgentId(agents[0]?.id || '');
                  setNewCaseOpen(true);
                },
              }
            : undefined
        }
        leftMetric={{
          value: pendingCases,
          label: 'Pending Clearance',
          subtext: `${cases.length} cases · ${totalAlerts} expiry alert(s)`,
        }}
        rightMetric={{
          value: `${clearancePct}%`,
          label: 'Cleared Ratio',
          subtext: `${clearedCases} released`,
          progressPct: clearancePct,
        }}
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      {/* 30-Day Document & Permit Expiry Alerts */}
      {totalAlerts > 0 && (
        <SectionCard
          title={`Compliance & Permit Expiry Alerts (${totalAlerts})`}
          subtitle="Documents, insurance policies, and permits expiring within 30 days or already expired"
        >
          <div className="grid md:grid-cols-3 gap-4 text-xs">
            {alerts.shipmentDocuments.map((d) => (
              <div key={d.id} className="p-3 rounded-md border border-amber-200 bg-amber-50/50">
                <p className="font-semibold text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle size={13} /> {d.title}
                </p>
                <p className="text-slate-600 mt-1">
                  Shipment <Link to={`/shipments/${d.shipmentId}`} className="font-mono font-semibold text-[#0B1A2E] underline">{d.trackingNumber}</Link>
                </p>
                <p className="font-mono text-amber-800 mt-0.5">Expires: {formatDate(d.expiryDate)}</p>
              </div>
            ))}
            {alerts.transporterDocuments.map((d) => (
              <div key={d.id} className="p-3 rounded-md border border-amber-200 bg-amber-50/50">
                <p className="font-semibold text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle size={13} /> {d.title}
                </p>
                <p className="text-slate-600 mt-1">Transporter: {d.entityName}</p>
                <p className="font-mono text-amber-800 mt-0.5">Expires: {formatDate(d.expiryDate)}</p>
              </div>
            ))}
            {alerts.vehicles.map((v) => (
              <div key={v.id} className="p-3 rounded-md border border-amber-200 bg-amber-50/50">
                <p className="font-semibold text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle size={13} /> Vehicle {v.registrationNo}
                </p>
                <p className="text-slate-600 mt-1">{v.transporterName}</p>
                <p className="font-mono text-amber-800 mt-0.5">
                  Ins: {formatDate(v.insuranceExpiry)} · Fit: {formatDate(v.fitnessExpiry)}
                </p>
              </div>
            ))}
          </div>
        </SectionCard>
      )}

      {/* Customs Cases Table */}
      <SectionCard
        title="Active & Cleared Customs Cases"
        subtitle="Internal workflow tracking for declarations, assessments, inspections, and border release (no direct government API claims)"
        noPadding
      >
        <div className="md:hidden divide-y divide-slate-100">
          {cases.length === 0 ? (
            <EmptyState title="No customs cases recorded" description="Open a customs clearance case for cross-border or international cargo." />
          ) : (
            cases.map((cc) => {
              const st = CUSTOMS_STATUS_META[cc.status] || { label: cc.status, tone: 'neutral' as const };
              return (
                <div key={cc.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono font-bold text-[#0B1A2E]">{cc.caseNumber}</p>
                      <Link to={`/shipments/${cc.shipmentId}`} className="font-mono font-semibold text-slate-700 underline">
                        {cc.trackingNumber}
                      </Link>
                      <span className="text-slate-500"> · {cc.customerName}</span>
                    </div>
                    <StatusText label={st.label} tone={st.tone} />
                  </div>
                  <p className="text-slate-700">
                    {cc.clearanceLocation} ({cc.regimeType}) · Agent: {cc.clearingAgentName || 'Unassigned'}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="font-mono font-semibold text-[#0B1A2E]">{formatUgx(cc.convertedTotalUgx)}</span>
                    {canEdit && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setEditCase(cc);
                          setUStatus(cc.status);
                          setUDeclRef(cc.declarationRef || '');
                          setUDuties(String(cc.dutiesTaxesAmount || 0));
                          setUFee(String(cc.clearingFeeAmount || 0));
                          setUInspect(Boolean(cc.inspectionRequired));
                          setUNotes(cc.inspectionNotes || '');
                        }}
                      >
                        <FileCheck2 size={13} /> Update
                      </Button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 font-medium">Case / Shipment</th>
                <th className="px-4 py-3 font-medium">Station &amp; Regime</th>
                <th className="px-4 py-3 font-medium">Clearing Agent</th>
                <th className="px-4 py-3 font-medium">Declaration Ref</th>
                <th className="px-4 py-3 font-medium text-right">Duties + Clearing</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cases.length === 0 ? (
                <tr>
                  <td colSpan={7}>
                    <EmptyState title="No customs cases recorded" description="Open a customs clearance case for cross-border or international cargo." />
                  </td>
                </tr>
              ) : (
                cases.map((cc) => {
                  const st = CUSTOMS_STATUS_META[cc.status] || { label: cc.status, tone: 'neutral' as const };
                  return (
                    <tr key={cc.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <p className="font-mono font-semibold text-slate-900">{cc.caseNumber}</p>
                        <Link to={`/shipments/${cc.shipmentId}`} className="font-mono font-semibold text-[#0B1A2E] hover:underline">
                          {cc.trackingNumber}
                        </Link>
                        <span className="text-slate-500"> · {cc.customerName}</span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{cc.clearanceLocation}</p>
                        <p className="text-slate-500">{cc.regimeType} · {cc.docCount} docs</p>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{cc.clearingAgentName || 'Unassigned'}</td>
                      <td className="px-4 py-3 font-mono text-slate-700">{cc.declarationRef || 'Pending entry'}</td>
                      <td className="px-4 py-3 text-right font-mono">
                        <p className="font-semibold text-slate-900">{formatUgx(cc.convertedTotalUgx)}</p>
                        <p className="text-[11px] text-slate-500">
                          Fee: {formatMoney(cc.clearingFeeAmount, cc.currency)}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <StatusText label={st.label} tone={st.tone} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canEdit && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => {
                              setEditCase(cc);
                              setUStatus(cc.status);
                              setUDeclRef(cc.declarationRef || '');
                              setUDuties(String(cc.dutiesTaxesAmount || 0));
                              setUFee(String(cc.clearingFeeAmount || 0));
                              setUInspect(Boolean(cc.inspectionRequired));
                              setUNotes(cc.inspectionNotes || '');
                            }}
                          >
                            <FileCheck2 size={13} /> Update
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Clearing Agents Directory */}
      {isInternal && (
        <SectionCard
          title="Partner Clearing & Forwarding Agents"
          subtitle="Independent customs brokers operating across Mombasa, Malaba, Busia, Entebbe, and Kampala"
          action={
            <Button size="sm" variant="secondary" onClick={() => setNewAgentOpen(true)}>
              <Plus size={13} /> Add Agent
            </Button>
          }
          noPadding
        >
          {agents.length === 0 ? (
            <EmptyState
              title="No clearing agents added yet"
              description="Add your trusted border or airport clearing brokers to assign customs declarations and duties."
              action={
                <Button size="sm" variant="accent" onClick={() => setNewAgentOpen(true)}>
                  <Plus size={14} /> Add Clearing Agent
                </Button>
              }
            />
          ) : (
            <>
          <div className="md:hidden divide-y divide-slate-100">
            {agents.map((a) => (
              <div key={a.id} className="p-4 space-y-1 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-semibold text-slate-900">{a.companyName}</p>
                  <span className="font-mono font-semibold text-[#0B1A2E]">{a.activeCases} active</span>
                </div>
                <p className="text-slate-700">{a.contactPerson} · <span className="font-mono">{a.phone}</span></p>
                <p className="text-slate-500">
                  {a.licenceNumber || '—'} · {[a.borderPosts, a.portsAirports].filter(Boolean).join(' / ') || 'Regional'}
                </p>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Clearing Firm</th>
                  <th className="px-4 py-2.5 font-medium">Contact</th>
                  <th className="px-4 py-2.5 font-medium">Licence &amp; Stations</th>
                  <th className="px-4 py-2.5 font-medium text-right">Active Cases</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {agents.map((a) => (
                  <tr key={a.id}>
                    <td className="px-4 py-2.5 font-semibold text-slate-900">{a.companyName}</td>
                    <td className="px-4 py-2.5 text-slate-700">{a.contactPerson} · <span className="font-mono">{a.phone}</span></td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {a.licenceNumber || '—'} · {[a.borderPosts, a.portsAirports].filter(Boolean).join(' / ') || 'Regional'}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900">{a.activeCases}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
            </>
          )}
        </SectionCard>
      )}

      {/* Open Customs Case Modal */}
      <Modal open={newCaseOpen} onClose={() => setNewCaseOpen(false)} title="Open Customs Clearance Case">
        <form onSubmit={handleCreateCase} className="space-y-4">
          <FormField label="Shipment" required>
            <select className="bcl-input" value={cShipmentId} onChange={(e) => setCShipmentId(e.target.value)} required>
              <option value="">Select shipment...</option>
              {shipments.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.trackingNumber} — {s.originCity} → {s.destCity} ({s.customerName})
                </option>
              ))}
            </select>
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Clearing Agent Partner">
              <select className="bcl-input" value={cAgentId} onChange={(e) => setCAgentId(e.target.value)}>
                <option value="">Assign later</option>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.companyName}</option>)}
              </select>
            </FormField>
            <FormField label="Customs Regime">
              <select className="bcl-input" value={cRegime} onChange={(e) => setCRegime(e.target.value)}>
                <option value="IMPORT">IMPORT</option>
                <option value="EXPORT">EXPORT</option>
                <option value="TRANSIT">TRANSIT</option>
                <option value="WAREHOUSING">WAREHOUSING</option>
              </select>
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Clearance Location" required>
              <input className="bcl-input" value={cLocation} onChange={(e) => setCLocation(e.target.value)} required />
            </FormField>
            <FormField label="Border Post / Port">
              <input className="bcl-input" value={cBorder} onChange={(e) => setCBorder(e.target.value)} />
            </FormField>
          </div>
          <FormField label="Declaration Reference (e.g. C-Number / T1)">
            <input className="bcl-input font-mono" value={cDeclRef} onChange={(e) => setCDeclRef(e.target.value)} />
          </FormField>
          <div className="grid sm:grid-cols-4 gap-3">
            <FormField label="Duties & Taxes">
              <input type="number" className="bcl-input font-mono" value={cDuties} onChange={(e) => setCDuties(e.target.value)} />
            </FormField>
            <FormField label="Clearing Fee">
              <input type="number" className="bcl-input font-mono" value={cFee} onChange={(e) => setCFee(e.target.value)} />
            </FormField>
            <FormField label="Currency">
              <select className="bcl-input" value={cCurrency} onChange={(e) => setCCurrency(e.target.value)}>
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </FormField>
            <FormField label="FX to UGX">
              <input type="number" step="0.01" className="bcl-input font-mono" disabled={cCurrency === 'UGX'} value={cCurrency === 'UGX' ? '1' : cFx} onChange={(e) => setCFx(e.target.value)} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewCaseOpen(false)}>Cancel</Button>
            <Button type="submit">Open Case</Button>
          </div>
        </form>
      </Modal>

      {/* Update Customs Case Modal */}
      <Modal open={Boolean(editCase)} onClose={() => setEditCase(null)} title={`Update Customs Clearance · ${editCase?.caseNumber || ''}`}>
        <form onSubmit={handleUpdateCase} className="space-y-4">
          <FormField label="Clearance Status" required>
            <select className="bcl-input" value={uStatus} onChange={(e) => setUStatus(e.target.value)}>
              {Object.entries(CUSTOMS_STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Customs Declaration Reference">
            <input className="bcl-input font-mono" value={uDeclRef} onChange={(e) => setUDeclRef(e.target.value)} />
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Assessed Duties & Taxes">
              <input type="number" className="bcl-input font-mono" value={uDuties} onChange={(e) => setUDuties(e.target.value)} />
            </FormField>
            <FormField label="Clearing Agent Fee">
              <input type="number" className="bcl-input font-mono" value={uFee} onChange={(e) => setUFee(e.target.value)} />
            </FormField>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input type="checkbox" checked={uInspect} onChange={(e) => setUInspect(e.target.checked)} />
            Physical customs inspection / verification required
          </label>
          <FormField label="Inspection / Release Notes">
            <textarea className="bcl-input min-h-[70px]" value={uNotes} onChange={(e) => setUNotes(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditCase(null)}>Cancel</Button>
            <Button type="submit"><ShieldCheck size={14} /> Save Clearance Progress</Button>
          </div>
        </form>
      </Modal>

      {/* Register Clearing Agent Modal */}
      <Modal open={newAgentOpen} onClose={() => setNewAgentOpen(false)} title="Register Partner Clearing Agent">
        <form onSubmit={handleCreateAgent} className="space-y-4">
          <FormField label="Clearing Company Name" required>
            <input className="bcl-input" value={aName} onChange={(e) => setAName(e.target.value)} required />
          </FormField>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Contact Person" required>
              <input className="bcl-input" value={aContact} onChange={(e) => setAContact(e.target.value)} required />
            </FormField>
            <FormField label="Phone" required>
              <input className="bcl-input font-mono" value={aPhone} onChange={(e) => setAPhone(e.target.value)} required />
            </FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Email">
              <input type="email" className="bcl-input" value={aEmail} onChange={(e) => setAEmail(e.target.value)} />
            </FormField>
            <FormField label="Customs Broker Licence No.">
              <input className="bcl-input font-mono" value={aLic} onChange={(e) => setALic(e.target.value)} />
            </FormField>
          </div>
          <FormField label="Operating Borders / Ports">
            <input className="bcl-input" value={aLocs} onChange={(e) => setALocs(e.target.value)} />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewAgentOpen(false)}>Cancel</Button>
            <Button type="submit">Register Clearing Agent</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
