import {
  Building2,
  Cloud,
  CloudUpload,
  Database,
  HardDrive,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  ShieldCheck,
  Upload,
  User,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { SupabaseAuthModal } from '../components/WorkspaceSwitcher';
import {
  AlertBanner,
  Button,
  FormField,
  Modal,
  PageHeader,
  SectionCard,
  StatusText,
  TabBar,
} from '../components/ui';
import { useAuth, type UserRole } from '../context/AuthContext';
import { api, ApiError, setStoredToken } from '../lib/api';
import { CORE_ROLE_LABELS, ROLE_LABELS } from '../lib/format';
import { useRegisterTabCreateAction } from '../lib/tabAction';

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string | null;
  isActive: number;
  customerName?: string | null;
  transporterName?: string | null;
  clearingAgentName?: string | null;
  driverProfileName?: string | null;
}

interface CompanySettings {
  companyName: string;
  logoUrl?: string | null;
  address?: string | null;
  phone?: string | null;
  secondaryPhone?: string | null;
  email?: string | null;
  website?: string | null;
  registrationNo?: string | null;
  tin?: string | null;
  defaultCurrency: string;
  timezone: string;
  dateFormat: string;
  defaultVatRate: number;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  trackingPrefix: string;
  paymentInstructions?: string | null;
  invoiceTerms?: string | null;
}

interface RefOption {
  id: string;
  label: string;
}

type SettingsTabId = 'account' | 'company' | 'team' | 'channels';

const CORE_ROLES: UserRole[] = [
  'SUPER_ADMIN',
  'MANAGEMENT',
  'OPERATIONS',
  'FINANCE',
  'CLEARING_AGENT',
  'TRANSPORTER_ADMIN',
  'DRIVER',
  'CUSTOMER',
];

const ROLE_GUIDANCE: Record<UserRole, string> = {
  SUPER_ADMIN: 'Full control of the company workspace, security, settings, users, and every logistics module. Assign this only to the system owner.',
  MANAGEMENT: 'Oversees daily performance, approves operational decisions, monitors shipments, partners, reports, and team activity.',
  OPERATIONS: 'Creates and coordinates shipments, customers, transport assignments, route progress, documents, and delivery follow-up.',
  FINANCE: 'Manages quotations, customer invoices, supplier invoices, expenses, receipts, payment allocation, and financial reports.',
  CLEARING_AGENT: 'External customs partner account. Can access only its linked clearing agency cases, customs documents, duties, and release updates.',
  TRANSPORTER_ADMIN: 'External transport-company account. Manages its linked fleet, drivers, compliance documents, assigned trips, quotations, and supplier invoices.',
  DRIVER: 'Mobile trip account linked to one registered driver profile. Views assigned trips, records checkpoints, uploads delivery evidence, and captures proof of delivery.',
  CUSTOMER: 'Customer portal account linked to one customer organisation. Requests quotations, books and tracks shipments, views documents and invoices, and contacts operations.',
};

export function SettingsUsersPage() {
  const { user, branding, hasRole, providers, supabaseConfig, allowDemoWorkspaces, logout, refreshSession } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const companySectionRef = useRef<HTMLDivElement>(null);
  const securitySectionRef = useRef<HTMLDivElement>(null);

  const isSuperAdmin = hasRole('SUPER_ADMIN');
  const canManageUsers = hasRole('SUPER_ADMIN', 'MANAGEMENT');

  const [activeTab, setActiveTab] = useState<SettingsTabId>('account');
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [customers, setCustomers] = useState<RefOption[]>([]);
  const [drivers, setDrivers] = useState<RefOption[]>([]);
  const [transporters, setTransporters] = useState<RefOption[]>([]);
  const [clearingAgents, setClearingAgents] = useState<RefOption[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Supabase modal & diagnostics
  const [sbModalOpen, setSbModalOpen] = useState(false);
  const [sbChecking, setSbChecking] = useState(false);
  const [sbSyncing, setSbSyncing] = useState(false);
  const [sbBucketBusy, setSbBucketBusy] = useState(false);
  const [sbLiveStatus, setSbLiveStatus] = useState<{
    configured: boolean;
    backendConfigured: boolean;
    storageConfigured: boolean;
    authReachable: boolean;
    databaseReachable: boolean;
    storageReachable: boolean;
    googleEnabled: boolean;
    emailEnabled: boolean;
    url: string;
    buckets: Array<{ name: string; exists: boolean; public: boolean }>;
    tableCounts?: { users: number | null; shipments: number | null; customers: number | null };
    needsSqlMigration: boolean;
    message: string;
  } | null>(null);

  // Create user modal
  const [newUserOpen, setNewUserOpen] = useState(false);
  const [uName, setUName] = useState('');
  const [uEmail, setUEmail] = useState('');
  const [uPhone, setUPhone] = useState('+256');
  const [uRole, setURole] = useState<UserRole>('OPERATIONS');
  const [uPass, setUPass] = useState('');
  const [uCustomerId, setUCustomerId] = useState('');
  const [uDriverId, setUDriverId] = useState('');
  const [uTransporterId, setUTransporterId] = useState('');
  const [uClearingAgentId, setUClearingAgentId] = useState('');

  // Change password state
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');

  const checkSupabaseStatus = useCallback(async () => {
    setSbChecking(true);
    try {
      const res = await api.get<typeof sbLiveStatus>('/auth/supabase-status');
      setSbLiveStatus(res);
    } catch (err) {
      setSbLiveStatus({
        configured: supabaseConfig.configured,
        backendConfigured: supabaseConfig.backendConfigured,
        storageConfigured: supabaseConfig.storageConfigured,
        authReachable: false,
        databaseReachable: false,
        storageReachable: false,
        googleEnabled: supabaseConfig.googleEnabled,
        emailEnabled: supabaseConfig.emailEnabled,
        url: supabaseConfig.url,
        buckets: [
          { name: supabaseConfig.buckets.shipmentDocuments, exists: false, public: false },
          { name: supabaseConfig.buckets.transporterDocuments, exists: false, public: false },
          { name: supabaseConfig.buckets.podDeliveries, exists: false, public: false },
          { name: supabaseConfig.buckets.companyLogos, exists: false, public: true },
        ],
        needsSqlMigration: true,
        message: err instanceof ApiError ? err.message : 'Unable to reach /api/auth/supabase-status.',
      });
    } finally {
      setSbChecking(false);
    }
  }, [supabaseConfig]);

  const handleEnsureBuckets = async () => {
    setError(null);
    setSuccess(null);
    setSbBucketBusy(true);
    try {
      const res = await api.post<{ ok: boolean; message: string }>('/auth/supabase-buckets/ensure');
      setSuccess(res.message);
      await checkSupabaseStatus();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to verify storage buckets.');
    } finally {
      setSbBucketBusy(false);
    }
  };

  const handleSyncDatabase = async () => {
    setError(null);
    setSuccess(null);
    setSbSyncing(true);
    try {
      const res = await api.post<{ ok: boolean; message: string }>('/auth/supabase-sync');
      if (res.ok) setSuccess(res.message);
      else setError(res.message);
      await checkSupabaseStatus();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sync database.');
    } finally {
      setSbSyncing(false);
    }
  };

  const loadAll = useCallback(async () => {
    try {
      const stg = await api.get<CompanySettings>('/settings');
      setSettings(stg);
      if (canManageUsers) {
        const [uRes, cRes, dRes, tRes, aRes] = await Promise.all([
          api.get<{ data: UserRow[] }>('/users'),
          api.get<{ data: Array<{ id: string; companyName: string }> }>('/customers'),
          api.get<{ data: Array<{ id: string; name: string; transporterName: string }> }>('/drivers'),
          api.get<{ data: Array<{ id: string; businessName: string }> }>('/transporters'),
          api.get<{ data: Array<{ id: string; companyName: string }> }>('/clearing-agents'),
        ]);
        setUsers(uRes.data || []);
        setCustomers((cRes.data || []).map((x) => ({ id: x.id, label: x.companyName })));
        setDrivers((dRes.data || []).map((x) => ({ id: x.id, label: `${x.name} (${x.transporterName})` })));
        setTransporters((tRes.data || []).map((x) => ({ id: x.id, label: x.businessName })));
        setClearingAgents((aRes.data || []).map((x) => ({ id: x.id, label: x.companyName })));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load settings.');
    }
  }, [canManageUsers]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectTab = useCallback(
    (tabId: SettingsTabId) => {
      setActiveTab(tabId);
      const next = new URLSearchParams(searchParams);
      next.set('tab', tabId);
      next.delete('new');
      next.delete('focus');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  useEffect(() => {
    const requestedTab = searchParams.get('tab') as SettingsTabId | null;
    const newAction = searchParams.get('new');
    const focus = searchParams.get('focus');

    if (requestedTab && ['account', 'company', 'team', 'channels'].includes(requestedTab)) {
      if (requestedTab === 'team' && !canManageUsers) setActiveTab('account');
      else setActiveTab(requestedTab);
    }
    if (newAction === 'user' && canManageUsers) {
      setActiveTab('team');
      setNewUserOpen(true);
      const next = new URLSearchParams(searchParams);
      next.set('tab', 'team');
      next.delete('new');
      setSearchParams(next, { replace: true });
    }
    if (focus === 'company') {
      setActiveTab('company');
      const next = new URLSearchParams(searchParams);
      next.set('tab', 'company');
      next.delete('focus');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, canManageUsers]);

  useEffect(() => {
    if (location.hash === '#security') {
      setActiveTab('account');
      setTimeout(() => {
        securitySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 140);
    }
  }, [location.hash]);

  useEffect(() => {
    if (activeTab === 'channels' && !sbLiveStatus && !sbChecking) {
      void checkSupabaseStatus();
    }
  }, [activeTab, sbLiveStatus, sbChecking, checkSupabaseStatus]);

  useRegisterTabCreateAction(
    activeTab === 'team' && canManageUsers
      ? { label: 'Add User', onTrigger: () => setNewUserOpen(true) }
      : null,
    [activeTab, canManageUsers]
  );

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setError(null);
    try {
      await api.put('/settings', {
        companyName: settings.companyName,
        address: settings.address || null,
        phone: settings.phone || null,
        secondaryPhone: settings.secondaryPhone || null,
        email: settings.email || null,
        website: settings.website || null,
        registrationNo: settings.registrationNo || null,
        tin: settings.tin || null,
        defaultCurrency: settings.defaultCurrency,
        defaultVatRate: Number(settings.defaultVatRate) || 0,
        invoicePrefix: settings.invoicePrefix,
        nextInvoiceSeq: Number(settings.nextInvoiceSeq) || 1,
        trackingPrefix: settings.trackingPrefix,
        paymentInstructions: settings.paymentInstructions || null,
        invoiceTerms: settings.invoiceTerms || null,
      });
      setSuccess('Company settings saved.');
      await refreshSession();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update company settings.');
    }
  };

  const handleLogoUpload = async (file: File | null) => {
    if (!file) return;
    setError(null);
    const fd = new FormData();
    fd.append('logo', file);
    try {
      const res = await api.upload<{ logoUrl: string }>('/settings/logo', fd);
      setSettings((prev) => (prev ? { ...prev, logoUrl: res.logoUrl } : prev));
      setSuccess('Company logo updated.');
      await refreshSession();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Logo upload failed.');
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.post('/users', {
        name: uName,
        email: uEmail,
        phone: uPhone || null,
        role: uRole,
        password: uPass,
        customerId: uRole === 'CUSTOMER' ? uCustomerId || null : null,
        driverId: uRole === 'DRIVER' ? uDriverId || null : null,
        transporterId: uRole === 'TRANSPORTER_ADMIN' ? uTransporterId || null : null,
        clearingAgentId: uRole === 'CLEARING_AGENT' ? uClearingAgentId || null : null,
      });
      setNewUserOpen(false);
      setUName('');
      setUEmail('');
      setUPass('');
      setUCustomerId('');
      setUDriverId('');
      setUTransporterId('');
      setUClearingAgentId('');
      setSuccess(`User created with role ${CORE_ROLE_LABELS[uRole] || ROLE_LABELS[uRole]}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create user.');
    }
  };

  const handleToggleUser = async (u: UserRow) => {
    try {
      await api.put(`/users/${u.id}`, { isActive: !u.isActive });
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update user status.');
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await api.post<{ message: string; token: string }>('/auth/change-password', {
        currentPassword: curPw,
        newPassword: newPw,
      });
      if (res.token) setStoredToken(res.token);
      setCurPw('');
      setNewPw('');
      setSuccess('Your password has been updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to change password.');
    }
  };

  const profileInitials =
    (user?.name || 'Bainz')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'BC';

  return (
    <div className="space-y-5">
      <PageHeader
        title="Settings"
        subtitle="Account security, company profile, user access control, and cloud configuration"
        action={
          activeTab === 'team' && canManageUsers ? (
            <Button variant="accent" onClick={() => setNewUserOpen(true)}>
              <Plus size={15} /> Add User
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => setSbModalOpen(true)}>
              <KeyRound size={14} /> Account Sign In
            </Button>
          )
        }
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      <TabBar
        activeId={activeTab}
        onChange={selectTab}
        tabs={[
          { id: 'account', label: 'Account', icon: User },
          { id: 'company', label: 'Company Profile', icon: Building2 },
          ...(canManageUsers ? [{ id: 'team' as const, label: 'Team & Roles', icon: Users, count: users.length }] : []),
          { id: 'channels', label: 'Cloud & Storage', icon: Cloud },
        ]}
      />

      {/* TAB 1: ACCOUNT */}
      {activeTab === 'account' && (
        <div className="space-y-4">
          <SectionCard
            title="My Profile"
            icon={User}
            action={
              !allowDemoWorkspaces &&
              user && (
                <Button
                  size="sm"
                  variant="danger"
                  onClick={() => {
                    void logout().then(() => navigate('/', { replace: true }));
                  }}
                >
                  <LogOut size={13} /> Sign Out
                </Button>
              )
            }
          >
            <div className="flex flex-wrap items-center gap-3.5 text-xs">
              <span className="w-11 h-11 rounded-full bg-[#FF6B00] text-[#0B1A2E] font-display font-bold text-sm flex items-center justify-center shrink-0">
                {profileInitials}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-display font-bold text-sm text-[#0B1A2E] truncate">{user?.name || 'Staff Member'}</p>
                <p className="text-slate-600 truncate">
                  {user ? CORE_ROLE_LABELS[user.role] || ROLE_LABELS[user.role] : 'Staff'} ·{' '}
                  {user?.customerName || user?.transporterName || branding.companyName}
                </p>
                <p className="font-mono text-slate-500 truncate">
                  {user?.email || 'No email'} {user?.phone ? `· ${user.phone}` : ''}
                </p>
              </div>
            </div>
          </SectionCard>

          <div ref={securitySectionRef} id="security">
            <SectionCard
              title="Password & Security"
              icon={KeyRound}
              subtitle="Minimum 10 characters with uppercase, lowercase, number, and symbol"
            >
              <form onSubmit={handleChangePassword} className="grid sm:grid-cols-3 gap-3 items-end max-w-2xl">
                <FormField label="Current Password" required>
                  <input type="password" className="bcl-input" value={curPw} onChange={(e) => setCurPw(e.target.value)} required />
                </FormField>
                <FormField label="New Password" required>
                  <input type="password" className="bcl-input" value={newPw} onChange={(e) => setNewPw(e.target.value)} required />
                </FormField>
                <Button type="submit">
                  <KeyRound size={14} /> Update Password
                </Button>
              </form>
            </SectionCard>
          </div>
        </div>
      )}

      {/* TAB 2: COMPANY */}
      {activeTab === 'company' && (
        <div ref={companySectionRef}>
          {settings ? (
            <SectionCard
              title="Company Profile & Invoice Settings"
              icon={Building2}
              subtitle={
                isSuperAdmin
                  ? 'Official Uganda registration, TIN, address, contact numbers, and invoice numbering'
                  : 'View-only — only Administrators may modify company settings'
              }
            >
              <form onSubmit={handleSaveSettings} className="space-y-4">
                <div className="flex flex-wrap items-center gap-4 pb-3.5 border-b border-slate-100">
                  <BrandMark logoUrl={settings.logoUrl} companyName={settings.companyName} size="xl" />
                  {isSuperAdmin && (
                    <label className="inline-flex items-center gap-2 px-4 py-1.5 min-h-[36px] rounded-full border border-black/10 text-xs font-semibold text-[#0B1A2E] hover:bg-[#E6ECF4] cursor-pointer transition-colors">
                      <Upload size={14} /> Upload Official Logo
                      <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => handleLogoUpload(e.target.files?.[0] || null)} />
                    </label>
                  )}
                </div>

                <div className="grid sm:grid-cols-3 gap-4">
                  <FormField label="Company Name">
                    <input className="bcl-input" disabled={!isSuperAdmin} value={settings.companyName} onChange={(e) => setSettings({ ...settings, companyName: e.target.value })} />
                  </FormField>
                  <FormField label="Registration No. (URSB)">
                    <input className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.registrationNo || ''} onChange={(e) => setSettings({ ...settings, registrationNo: e.target.value })} />
                  </FormField>
                  <FormField label="Tax Identification Number (TIN)">
                    <input className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.tin || ''} onChange={(e) => setSettings({ ...settings, tin: e.target.value })} />
                  </FormField>
                  <FormField label="Telephone">
                    <input className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.phone || ''} onChange={(e) => setSettings({ ...settings, phone: e.target.value })} />
                  </FormField>
                  <FormField label="Email">
                    <input className="bcl-input" disabled={!isSuperAdmin} value={settings.email || ''} onChange={(e) => setSettings({ ...settings, email: e.target.value })} />
                  </FormField>
                  <FormField label="Website">
                    <input className="bcl-input" disabled={!isSuperAdmin} value={settings.website || ''} onChange={(e) => setSettings({ ...settings, website: e.target.value })} />
                  </FormField>
                </div>

                <FormField label="Physical Office Address">
                  <input className="bcl-input" disabled={!isSuperAdmin} value={settings.address || ''} onChange={(e) => setSettings({ ...settings, address: e.target.value })} />
                </FormField>

                <div className="grid sm:grid-cols-4 gap-4">
                  <FormField label="Default Currency">
                    <select className="bcl-input" disabled={!isSuperAdmin} value={settings.defaultCurrency} onChange={(e) => setSettings({ ...settings, defaultCurrency: e.target.value })}>
                      <option value="UGX">UGX</option>
                      <option value="USD">USD</option>
                      <option value="KES">KES</option>
                    </select>
                  </FormField>
                  <FormField label="Invoice Prefix">
                    <input className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.invoicePrefix} onChange={(e) => setSettings({ ...settings, invoicePrefix: e.target.value })} />
                  </FormField>
                  <FormField label="Next Invoice Seq">
                    <input type="number" className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.nextInvoiceSeq} onChange={(e) => setSettings({ ...settings, nextInvoiceSeq: Number(e.target.value) })} />
                  </FormField>
                  <FormField label="Default VAT %">
                    <input type="number" step="0.1" className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.defaultVatRate} onChange={(e) => setSettings({ ...settings, defaultVatRate: Number(e.target.value) })} />
                  </FormField>
                </div>

                <FormField label="Invoice Payment Instructions">
                  <textarea className="bcl-input min-h-[70px]" disabled={!isSuperAdmin} value={settings.paymentInstructions || ''} onChange={(e) => setSettings({ ...settings, paymentInstructions: e.target.value })} />
                </FormField>

                {isSuperAdmin && (
                  <div className="flex justify-end">
                    <Button type="submit" variant="accent">
                      <ShieldCheck size={14} /> Save Settings
                    </Button>
                  </div>
                )}
              </form>
            </SectionCard>
          ) : (
            <SectionCard title="Company Settings">
              <p className="text-xs text-slate-500">Loading company settings...</p>
            </SectionCard>
          )}
        </div>
      )}

      {/* TAB 3: TEAM & ROLES */}
      {activeTab === 'team' && canManageUsers && (
        <SectionCard title="Team & User Access" icon={Users} noPadding>
          <div className="p-4 border-b border-slate-100 space-y-3">
            <div>
              <p className="text-sm font-semibold text-[#0B1A2E]">Choose the right account for each person</p>
              <p className="text-xs text-slate-500 mt-1">Create one named account per staff member or partner contact. External accounts must be linked to the correct customer, transporter, driver, or clearing agency record so access stays restricted to that organisation's work.</p>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {CORE_ROLES.map((role) => (
                <div key={role} className="rounded-xl border border-slate-100 bg-[#F8FAFC] p-3">
                  <p className="text-xs font-semibold text-[#0B1A2E]">{CORE_ROLE_LABELS[role] || ROLE_LABELS[role]}</p>
                  <p className="text-[11px] leading-relaxed text-slate-600 mt-1">{ROLE_GUIDANCE[role]}</p>
                </div>
              ))}
            </div>
          </div>
          <div className="md:hidden divide-y divide-slate-100">
            {users.map((u) => (
              <div key={u.id} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{u.name}</p>
                    <p className="text-slate-500 truncate">{u.email}</p>
                  </div>
                  <StatusText label={u.isActive ? 'Active' : 'Inactive'} tone={u.isActive ? 'success' : 'danger'} />
                </div>
                <p className="text-slate-600">
                  {CORE_ROLE_LABELS[u.role] || ROLE_LABELS[u.role] || u.role} ·{' '}
                  {u.customerName || u.transporterName || u.clearingAgentName || u.driverProfileName || 'Bainz Staff'}
                </p>
                <div className="flex justify-end">
                  <Button size="sm" variant="secondary" onClick={() => handleToggleUser(u)}>
                    {u.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Name &amp; Email</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Linked Profile</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-900">{u.name}</p>
                      <p className="text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#0B1A2E]">
                      {CORE_ROLE_LABELS[u.role] || ROLE_LABELS[u.role] || u.role}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {u.customerName || u.transporterName || u.clearingAgentName || u.driverProfileName || 'Bainz Staff'}
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusText label={u.isActive ? 'Active' : 'Inactive'} tone={u.isActive ? 'success' : 'danger'} />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button size="sm" variant="secondary" onClick={() => handleToggleUser(u)}>
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* TAB 4: CLOUD & STORAGE */}
      {activeTab === 'channels' && (
        <SectionCard
          title="Supabase Cloud & File Storage"
          icon={Cloud}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={checkSupabaseStatus} disabled={sbChecking}>
                <RefreshCw size={13} /> {sbChecking ? 'Checking...' : 'Check Status'}
              </Button>
              {isSuperAdmin && (
                <>
                  <Button size="sm" variant="secondary" onClick={handleEnsureBuckets} disabled={sbBucketBusy}>
                    <HardDrive size={13} /> {sbBucketBusy ? 'Checking...' : 'Verify Buckets'}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={handleSyncDatabase} disabled={sbSyncing}>
                    <CloudUpload size={13} /> {sbSyncing ? 'Syncing...' : 'Sync Database'}
                  </Button>
                </>
              )}
              <Button size="sm" variant="accent" onClick={() => setSbModalOpen(true)}>
                <Database size={13} /> Sign In Options
              </Button>
            </div>
          }
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 border border-black/[0.06] rounded-xl text-xs">
            <div className="px-4 py-3">
              <p className="text-slate-500">Email Notifications (SMTP)</p>
              <div className="mt-1">
                <StatusText label={providers.emailConfigured ? 'Configured' : 'Unconfigured'} tone={providers.emailConfigured ? 'success' : 'neutral'} />
              </div>
            </div>
            <div className="px-4 py-3">
              <p className="text-slate-500">Supabase Auth &amp; Postgres</p>
              <div className="mt-1">
                <StatusText
                  label={sbLiveStatus?.databaseReachable ? 'Connected' : supabaseConfig.configured ? 'Configured' : 'Local Only'}
                  tone={sbLiveStatus?.databaseReachable ? 'success' : 'info'}
                />
              </div>
            </div>
            <div className="px-4 py-3">
              <p className="text-slate-500">Document Storage</p>
              <div className="mt-1">
                <StatusText
                  label={providers.supabaseStorageConfigured ? 'Supabase Storage' : 'Local Storage'}
                  tone={providers.supabaseStorageConfigured ? 'success' : 'info'}
                />
              </div>
            </div>
          </div>
          {sbLiveStatus?.message && (
            <p className="text-xs text-slate-600 mt-3 font-mono">{sbLiveStatus.message}</p>
          )}
        </SectionCard>
      )}

      {/* Add User Modal */}
      <Modal open={newUserOpen} onClose={() => setNewUserOpen(false)} title="Add Platform User">
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Full Name" required><input className="bcl-input" value={uName} onChange={(e) => setUName(e.target.value)} required /></FormField>
            <FormField label="Email" required><input type="email" className="bcl-input" value={uEmail} onChange={(e) => setUEmail(e.target.value)} required /></FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Role" required>
              <select className="bcl-input" value={uRole} onChange={(e) => setURole(e.target.value as UserRole)}>
                {CORE_ROLES.filter((r) => r !== 'SUPER_ADMIN' || isSuperAdmin).map((r) => (
                  <option key={r} value={r}>{CORE_ROLE_LABELS[r] || ROLE_LABELS[r]}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Phone"><input className="bcl-input font-mono" value={uPhone} onChange={(e) => setUPhone(e.target.value)} /></FormField>
          </div>

          {uRole === 'CUSTOMER' && (
            <FormField label="Linked Customer Organization" required>
              <select className="bcl-input" value={uCustomerId} onChange={(e) => setUCustomerId(e.target.value)} required>
                <option value="">Select customer...</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </FormField>
          )}
          <div className="rounded-xl border border-[#FF6B00]/20 bg-[#FFF7ED] p-3 text-xs text-slate-700">
            <span className="font-semibold text-[#0B1A2E]">{CORE_ROLE_LABELS[uRole] || ROLE_LABELS[uRole]}:</span> {ROLE_GUIDANCE[uRole]}
          </div>

          {uRole === 'TRANSPORTER_ADMIN' && (
            <FormField label="Linked Transport Company" required>
              <select className="bcl-input" value={uTransporterId} onChange={(e) => setUTransporterId(e.target.value)} required>
                <option value="">Select transport company...</option>
                {transporters.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </FormField>
          )}
          {uRole === 'CLEARING_AGENT' && (
            <FormField label="Linked Clearing Agency" required>
              <select className="bcl-input" value={uClearingAgentId} onChange={(e) => setUClearingAgentId(e.target.value)} required>
                <option value="">Select clearing agency...</option>
                {clearingAgents.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </FormField>
          )}
          {uRole === 'DRIVER' && (
            <FormField label="Linked Driver Profile" required>
              <select className="bcl-input" value={uDriverId} onChange={(e) => setUDriverId(e.target.value)} required>
                <option value="">Select driver...</option>
                {drivers.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </FormField>
          )}

          <FormField label="Initial Password" required hint="Min 10 chars with uppercase, lowercase, number, and symbol.">
            <input type="password" className="bcl-input" value={uPass} onChange={(e) => setUPass(e.target.value)} required />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewUserOpen(false)}>Cancel</Button>
            <Button type="submit" variant="accent">Create User</Button>
          </div>
        </form>
      </Modal>

      <SupabaseAuthModal open={sbModalOpen} onClose={() => setSbModalOpen(false)} />
    </div>
  );
}
