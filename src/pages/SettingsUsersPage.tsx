import {
  Building2,
  CloudUpload,
  Compass,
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
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { WORKSPACE_NAV_ITEMS } from '../components/SidebarNav';
import { BrandMark } from '../components/BrandMark';
import { PiloTabHero, type PiloHeroTab } from '../components/PiloTabHero';
import { SupabaseAuthModal } from '../components/WorkspaceSwitcher';
import { AlertBanner, Button, FormField, Modal, SearchBar, SectionCard, StatusText } from '../components/ui';
import { useAuth, type UserRole } from '../context/AuthContext';
import { api, ApiError, setStoredToken } from '../lib/api';
import { ROLE_LABELS } from '../lib/format';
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
  driverProfileName?: string | null;
  clearingAgentName?: string | null;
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

type ProfileTabId = 'account' | 'company' | 'team' | 'channels';

const ALL_ROLES: UserRole[] = [
  'SUPER_ADMIN',
  'MANAGEMENT',
  'OPERATIONS',
  'FINANCE',
  'CLEARING_AGENT',
  'TRANSPORTER_ADMIN',
  'DRIVER',
  'CUSTOMER',
];

export function SettingsUsersPage() {
  const { user, branding, hasRole, providers, supabaseConfig, allowDemoWorkspaces, logout, refreshSession } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const companySectionRef = useRef<HTMLDivElement>(null);
  const securitySectionRef = useRef<HTMLDivElement>(null);
  const [companyFocusHighlight, setCompanyFocusHighlight] = useState(false);
  const isSuperAdmin = hasRole('SUPER_ADMIN');
  const canManageUsers = hasRole('SUPER_ADMIN', 'MANAGEMENT');

  const [activeTab, setActiveTab] = useState<ProfileTabId>('account');
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [customers, setCustomers] = useState<RefOption[]>([]);
  const [transporters, setTransporters] = useState<RefOption[]>([]);
  const [drivers, setDrivers] = useState<RefOption[]>([]);
  const [agents, setAgents] = useState<RefOption[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Supabase live status, buckets, DB sync & auth modal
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
  const [uTransporterId, setUTransporterId] = useState('');
  const [uDriverId, setUDriverId] = useState('');
  const [uAgentId, setUAgentId] = useState('');

  // Change password state
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');

  // Quick waybill lookup
  const [trackCode, setTrackCode] = useState('');

  const visibleDepartments = useMemo(
    () =>
      WORKSPACE_NAV_ITEMS.filter(
        (item) => hasRole(...item.roles) && !['/', '/shipments', '/finance'].includes(item.to)
      ),
    [hasRole]
  );

  const checkSupabaseStatus = useCallback(async () => {
    setSbChecking(true);
    try {
      const res = await api.get<{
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
      }>('/auth/supabase-status');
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
      setError(err instanceof ApiError ? err.message : 'Unable to ensure Supabase storage buckets.');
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
      if (res.ok) {
        setSuccess(res.message);
      } else {
        setError(res.message);
      }
      await checkSupabaseStatus();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sync database to Supabase PostgreSQL.');
    } finally {
      setSbSyncing(false);
    }
  };

  const loadAll = useCallback(async () => {
    try {
      const stg = await api.get<CompanySettings>('/settings');
      setSettings(stg);
      if (canManageUsers) {
        const [uRes, cRes, tRes, dRes, aRes] = await Promise.all([
          api.get<{ data: UserRow[] }>('/users'),
          api.get<{ data: Array<{ id: string; companyName: string }> }>('/customers'),
          api.get<{ data: Array<{ id: string; businessName: string }> }>('/transporters'),
          api.get<{ data: Array<{ id: string; name: string; transporterName: string }> }>('/drivers'),
          api.get<{ data: Array<{ id: string; companyName: string }> }>('/clearing-agents'),
        ]);
        setUsers(uRes.data || []);
        setCustomers((cRes.data || []).map((x) => ({ id: x.id, label: x.companyName })));
        setTransporters((tRes.data || []).map((x) => ({ id: x.id, label: x.businessName })));
        setDrivers((dRes.data || []).map((x) => ({ id: x.id, label: `${x.name} (${x.transporterName})` })));
        setAgents((aRes.data || []).map((x) => ({ id: x.id, label: x.companyName })));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load settings.');
    }
  }, [canManageUsers]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const selectTab = useCallback(
    (tabId: ProfileTabId) => {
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
    const requestedTab = searchParams.get('tab') as ProfileTabId | null;
    const newAction = searchParams.get('new');
    const focus = searchParams.get('focus');

    if (requestedTab && ['account', 'company', 'team', 'channels'].includes(requestedTab)) {
      if (requestedTab === 'team' && !canManageUsers) {
        setActiveTab('account');
      } else {
        setActiveTab(requestedTab);
      }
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
      setCompanyFocusHighlight(true);
      setTimeout(() => {
        companySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      setTimeout(() => setCompanyFocusHighlight(false), 2800);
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
      : canManageUsers && activeTab === 'company'
        ? {
            label: 'Add User',
            onTrigger: () => {
              selectTab('team');
              setNewUserOpen(true);
            },
          }
        : { label: 'Supabase Auth', onTrigger: () => setSbModalOpen(true) },
    [activeTab, canManageUsers, selectTab]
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
        transporterId: uRole === 'TRANSPORTER_ADMIN' ? uTransporterId || null : null,
        driverId: uRole === 'DRIVER' ? uDriverId || null : null,
        clearingAgentId: uRole === 'CLEARING_AGENT' ? uAgentId || null : null,
      });
      setNewUserOpen(false);
      setUName('');
      setUEmail('');
      setUPass('');
      setSuccess(`User created with role ${ROLE_LABELS[uRole]}.`);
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
      setSuccess('Your password has been updated and older tokens invalidated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to change password.');
    }
  };

  const activeUsersCount = users.filter((u) => Boolean(u.isActive)).length;
  const activeUsersPct = users.length > 0 ? Math.round((activeUsersCount / users.length) * 100) : 100;

  const profileInitials =
    (user?.name || 'Bainz')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'BC';

  const profileTabs: PiloHeroTab[] = [
    { id: 'account', label: 'Account', icon: User },
    { id: 'company', label: 'Company', icon: Building2 },
    ...(canManageUsers ? [{ id: 'team', label: 'Team & Roles', icon: Users, badge: users.length }] : []),
    { id: 'channels', label: 'Integrations', icon: Database },
  ];

  const heroPrimaryAction =
    activeTab === 'team' && canManageUsers
      ? {
          title: 'Provision User',
          subtitle: 'Create staff, partner, clearing or customer account',
          onClick: () => setNewUserOpen(true),
        }
      : activeTab === 'company'
        ? {
            title: isSuperAdmin ? 'Company & Legal Profile' : 'Company Profile',
            subtitle: isSuperAdmin ? 'Update branding, TIN, VAT & invoice details' : 'Official registration & billing info',
            onClick: () => companySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
          }
        : activeTab === 'channels'
          ? {
              title: 'Supabase Sign In',
              subtitle: supabaseConfig.configured ? 'Sign in with Google, Email, or Magic Link' : 'Connect Supabase credentials',
              onClick: () => setSbModalOpen(true),
            }
          : canManageUsers
            ? {
                title: 'Provision User',
                subtitle: 'Add team member or partner portal account',
                onClick: () => {
                  selectTab('team');
                  setNewUserOpen(true);
                },
              }
            : {
                title: 'Supabase Account',
                subtitle: 'Sign in with Google, Email, or Magic Link',
                onClick: () => setSbModalOpen(true),
              };

  return (
    <div className="space-y-4">
      <PiloTabHero
        title="Profile & Settings"
        subtitle="Account, branding, team access & Supabase cloud integration"
        primaryAction={heroPrimaryAction}
        leftMetric={{
          value: canManageUsers ? users.length : 8,
          label: canManageUsers ? 'Total Accounts' : 'RBAC Roles',
          subtext: canManageUsers ? `${activeUsersCount} active accounts` : 'Role-scoped portals',
        }}
        rightMetric={{
          value: `${activeUsersPct}%`,
          label: 'Active Account Rate',
          subtext: supabaseConfig.configured ? 'Supabase + JWT' : 'JWT + HttpOnly',
          progressPct: activeUsersPct,
        }}
        tabs={profileTabs}
        activeTab={activeTab}
        onTabChange={(id) => selectTab(id as ProfileTabId)}
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      {/* TAB 1: ACCOUNT, DEPARTMENTS & SECURITY */}
      {activeTab === 'account' && (
        <div className="space-y-4">
          <SectionCard
            title="My Profile"
            action={
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm" variant="secondary" onClick={() => setSbModalOpen(true)}>
                  <KeyRound size={13} /> {supabaseConfig.configured ? 'Supabase Sign In' : 'Sign In / Switch'}
                </Button>
                {!allowDemoWorkspaces && user && (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      void logout().then(() => navigate('/', { replace: true }));
                    }}
                  >
                    <LogOut size={13} /> Sign Out
                  </Button>
                )}
              </div>
            }
          >
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <span className="w-12 h-12 rounded-full bg-[#0B1A2E] text-[#FF6B00] font-display font-bold text-base flex items-center justify-center shrink-0">
                {profileInitials}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-display font-bold text-base text-[#0B1A2E] truncate">{user?.name || 'Operations User'}</p>
                <p className="text-slate-600 truncate">
                  {user ? ROLE_LABELS[user.role] : 'Staff'} ·{' '}
                  {user?.customerName || user?.transporterName || user?.clearingAgentName || branding.companyName}
                </p>
                <p className="font-mono text-slate-500 truncate">
                  {user?.email || 'No email'} {user?.phone ? `· ${user.phone}` : ''}
                </p>
              </div>
            </div>
          </SectionCard>

          <SectionCard
            title="Departments & Quick Track"
            subtitle="Direct workspace shortcuts and public waybill lookup"
          >
            <div className="space-y-4">
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {visibleDepartments.map((dept) => {
                  const Icon = dept.icon;
                  return (
                    <Link
                      key={dept.to}
                      to={dept.to}
                      className="group flex items-center gap-3 p-3 rounded-2xl bg-[#F3F6FA] hover:bg-[#0B1A2E] text-[#0B1A2E] hover:text-white border border-black/5 transition-colors min-w-0"
                    >
                      <span className="w-9 h-9 rounded-xl bg-white group-hover:bg-[#FF6B00] text-[#0B1A2E] flex items-center justify-center shrink-0 border border-black/5 transition-colors">
                        <Icon size={16} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{dept.shortLabel}</p>
                        <p className="text-[11px] text-slate-500 group-hover:text-slate-300 truncate">{dept.label}</p>
                      </div>
                    </Link>
                  );
                })}

                <Link
                  to="/track"
                  className="group flex items-center gap-3 p-3 rounded-2xl bg-[#F3F6FA] hover:bg-[#0B1A2E] text-[#0B1A2E] hover:text-white border border-black/5 transition-colors min-w-0"
                >
                  <span className="w-9 h-9 rounded-xl bg-white group-hover:bg-[#FF6B00] text-[#0B1A2E] flex items-center justify-center shrink-0 border border-black/5 transition-colors">
                    <Compass size={16} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">Tracker</p>
                    <p className="text-[11px] text-slate-500 group-hover:text-slate-300 truncate">Public Tracking</p>
                  </div>
                </Link>
              </div>

              <div className="pt-3 border-t border-slate-100">
                <SearchBar
                  value={trackCode}
                  onChange={setTrackCode}
                  onSubmit={() => {
                    const code = trackCode.trim();
                    navigate(code ? `/track?code=${encodeURIComponent(code.toUpperCase())}` : '/track');
                  }}
                  placeholder="Track waybill or container (e.g. BCL-...)"
                  ariaLabel="Track shipment waybill number"
                  size="md"
                  mono
                  submitLabel="Track"
                  submitVariant="dark"
                />
              </div>
            </div>
          </SectionCard>

          <div ref={securitySectionRef} id="security">
            <SectionCard
              title="Password & Security"
              subtitle="Update your password (minimum 10 characters with uppercase, lowercase, number, and symbol)"
            >
              <form onSubmit={handleChangePassword} className="grid sm:grid-cols-3 gap-4 items-end max-w-2xl">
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

      {/* TAB 2: COMPANY BRANDING & LEGAL */}
      {activeTab === 'company' && (
        <>
          {settings ? (
            <div
              ref={companySectionRef}
              className={`rounded-3xl transition-all ${companyFocusHighlight ? 'ring-2 ring-[#FF6B00] ring-offset-2' : ''}`}
            >
              <SectionCard
                title="Company Branding & Legal Configuration"
                subtitle={
                  isSuperAdmin
                    ? 'Official Uganda registration, TIN, address, contact numbers, and invoice numbering'
                    : 'View-only — only Super Administrators may modify legal company settings'
                }
              >
                {isSuperAdmin && (!settings.phone || !settings.tin || !settings.paymentInstructions) && (
                  <div className="mb-4 rounded-2xl bg-[#E6ECF4] border border-black/8 px-4 py-3 text-xs text-[#0B1A2E]">
                    <p className="font-semibold">Complete your Day-1 company profile</p>
                    <p className="text-slate-600 mt-0.5">
                      Add your URSB registration, TIN, telephone, and bank or mobile money instructions so printed customer invoices and tracking pages carry your official details.
                    </p>
                  </div>
                )}
                <form onSubmit={handleSaveSettings} className="space-y-4">
                  <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-slate-100">
                    <BrandMark logoUrl={settings.logoUrl} companyName={settings.companyName} size="xl" />
                    {isSuperAdmin && (
                      <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full border border-black/10 text-xs font-semibold text-[#0B1A2E] hover:bg-[#E6ECF4] cursor-pointer transition-colors">
                        <Upload size={14} /> Upload Official Logo
                        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => handleLogoUpload(e.target.files?.[0] || null)} />
                      </label>
                    )}
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4">
                    <FormField label="Company Name">
                      <input className="bcl-input" disabled={!isSuperAdmin} value={settings.companyName} onChange={(e) => setSettings({ ...settings, companyName: e.target.value })} />
                    </FormField>
                    <FormField label="Company Registration No. (URSB)">
                      <input className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.registrationNo || ''} onChange={(e) => setSettings({ ...settings, registrationNo: e.target.value })} placeholder="Enter official registration no." />
                    </FormField>
                    <FormField label="Tax Identification Number (TIN)">
                      <input className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.tin || ''} onChange={(e) => setSettings({ ...settings, tin: e.target.value })} placeholder="Enter official URA TIN" />
                    </FormField>
                  </div>

                  <div className="grid sm:grid-cols-3 gap-4">
                    <FormField label="Primary Telephone (+256)">
                      <input className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.phone || ''} onChange={(e) => setSettings({ ...settings, phone: e.target.value })} placeholder="+256 ..." />
                    </FormField>
                    <FormField label="Official Email">
                      <input className="bcl-input" disabled={!isSuperAdmin} value={settings.email || ''} onChange={(e) => setSettings({ ...settings, email: e.target.value })} placeholder="operations@..." />
                    </FormField>
                    <FormField label="Website">
                      <input className="bcl-input" disabled={!isSuperAdmin} value={settings.website || ''} onChange={(e) => setSettings({ ...settings, website: e.target.value })} placeholder="https://..." />
                    </FormField>
                  </div>

                  <FormField label="Physical Office Address">
                    <input className="bcl-input" disabled={!isSuperAdmin} value={settings.address || ''} onChange={(e) => setSettings({ ...settings, address: e.target.value })} placeholder="Enter official office address" />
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
                    <FormField label="Next Invoice Sequence">
                      <input type="number" className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.nextInvoiceSeq} onChange={(e) => setSettings({ ...settings, nextInvoiceSeq: Number(e.target.value) })} />
                    </FormField>
                    <FormField label="Default VAT %">
                      <input type="number" step="0.1" className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.defaultVatRate} onChange={(e) => setSettings({ ...settings, defaultVatRate: Number(e.target.value) })} />
                    </FormField>
                  </div>

                  <FormField label="Invoice Bank / Mobile Money Payment Instructions">
                    <textarea className="bcl-input min-h-[70px]" disabled={!isSuperAdmin} value={settings.paymentInstructions || ''} onChange={(e) => setSettings({ ...settings, paymentInstructions: e.target.value })} placeholder="Enter official bank accounts or merchant codes shown on printed customer invoices..." />
                  </FormField>

                  {isSuperAdmin && (
                    <div className="flex justify-end">
                      <Button type="submit">
                        <ShieldCheck size={14} /> Save Official Settings
                      </Button>
                    </div>
                  )}
                </form>
              </SectionCard>
            </div>
          ) : (
            <SectionCard title="Company Settings">
              <p className="text-xs text-slate-500">Loading company settings...</p>
            </SectionCard>
          )}
        </>
      )}

      {/* TAB 3: TEAM & 8-ROLE ACCESS CONTROL */}
      {activeTab === 'team' && canManageUsers && (
        <SectionCard
          title="Users & 8-Role Access Control"
          subtitle="Provision internal staff, Clearing Agents, Transporter Admins, Drivers, and Customer accounts"
          action={
            <Button size="sm" variant="accent" onClick={() => setNewUserOpen(true)}>
              <Plus size={13} /> Provision User
            </Button>
          }
          noPadding
        >
          <div className="md:hidden divide-y divide-slate-100">
            {users.map((u) => (
              <div key={u.id} className="p-4 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 truncate">{u.name}</p>
                    <p className="text-slate-500 truncate">{u.email}</p>
                  </div>
                  <StatusText label={u.isActive ? 'Active' : 'Deactivated'} tone={u.isActive ? 'success' : 'danger'} />
                </div>
                <p className="text-slate-600">
                  {ROLE_LABELS[u.role] || u.role} ·{' '}
                  {u.customerName || u.transporterName || u.driverProfileName || u.clearingAgentName || 'Bainz Internal'}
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
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Name &amp; Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Linked Organization / Profile</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{u.name}</p>
                      <p className="text-slate-500">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 font-medium text-[#0B1A2E]">{ROLE_LABELS[u.role] || u.role}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {u.customerName || u.transporterName || u.driverProfileName || u.clearingAgentName || 'Bainz Internal'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusText label={u.isActive ? 'Active' : 'Deactivated'} tone={u.isActive ? 'success' : 'danger'} />
                    </td>
                    <td className="px-4 py-3 text-right">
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

      {/* TAB 4: INTEGRATIONS & SUPABASE STATUS */}
      {activeTab === 'channels' && (
        <SectionCard
          title="Platform Channels & Supabase Cloud"
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={checkSupabaseStatus} disabled={sbChecking}>
                <RefreshCw size={13} className={sbChecking ? 'animate-spin' : ''} /> {sbChecking ? 'Checking...' : 'Check Status'}
              </Button>
              {isSuperAdmin && (
                <>
                  <Button size="sm" variant="secondary" onClick={handleEnsureBuckets} disabled={sbBucketBusy}>
                    <HardDrive size={13} /> {sbBucketBusy ? 'Verifying...' : 'Ensure Buckets'}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={handleSyncDatabase} disabled={sbSyncing}>
                    <CloudUpload size={13} className={sbSyncing ? 'animate-pulse' : ''} /> {sbSyncing ? 'Syncing...' : 'Sync Database'}
                  </Button>
                </>
              )}
              <Button size="sm" variant="accent" onClick={() => setSbModalOpen(true)}>
                <Database size={13} /> Supabase Sign In
              </Button>
            </div>
          }
        >
          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="p-3 rounded-2xl border border-slate-200 bg-slate-50">
              <p className="text-slate-500">In-App &amp; Socket.io</p>
              <div className="mt-1"><StatusText label="Active" tone="success" /></div>
            </div>
            <div className="p-3 rounded-2xl border border-slate-200 bg-slate-50">
              <p className="text-slate-500">Email (SMTP)</p>
              <div className="mt-1">
                <StatusText label={providers.emailConfigured ? 'Configured' : 'Unconfigured'} tone={providers.emailConfigured ? 'success' : 'neutral'} />
              </div>
            </div>
            <div className="p-3 rounded-2xl border border-slate-200 bg-slate-50">
              <p className="text-slate-500">SMS / WhatsApp</p>
              <div className="mt-1">
                <StatusText
                  label={providers.smsConfigured || providers.whatsappConfigured ? 'Configured' : 'Unconfigured'}
                  tone={providers.smsConfigured || providers.whatsappConfigured ? 'success' : 'neutral'}
                />
              </div>
            </div>
            <div className="p-3 rounded-2xl border border-slate-200 bg-slate-50">
              <p className="text-slate-500">Document Storage</p>
              <div className="mt-1">
                <StatusText
                  label={providers.supabaseStorageConfigured ? 'Supabase Storage' : 'Local Verified Disk'}
                  tone={providers.supabaseStorageConfigured ? 'success' : 'info'}
                />
              </div>
            </div>
          </div>

          <div className="mt-4 p-4 rounded-2xl bg-[#0B1A2E] text-white border border-white/10 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-display font-bold text-sm text-white">Supabase Auth, PostgreSQL &amp; Storage</p>
                <p className="text-[11px] text-slate-400 mt-0.5 font-mono truncate">
                  {sbLiveStatus?.url || supabaseConfig.url || 'Project URL not configured'}
                </p>
              </div>
              <StatusText
                label={
                  sbLiveStatus
                    ? sbLiveStatus.databaseReachable && sbLiveStatus.storageReachable
                      ? 'Full Stack Connected'
                      : sbLiveStatus.authReachable
                        ? 'Auth & Storage Ready'
                        : 'Offline / Env Pending'
                    : supabaseConfig.configured && supabaseConfig.backendConfigured
                      ? 'Configured'
                      : supabaseConfig.configured
                        ? 'Client Only'
                        : 'Env Pending'
                }
                tone={
                  sbLiveStatus?.databaseReachable
                    ? 'success'
                    : sbLiveStatus?.authReachable || supabaseConfig.configured
                      ? 'info'
                      : 'neutral'
                }
              />
            </div>

            <dl className="grid sm:grid-cols-4 gap-3 pt-3 border-t border-white/10">
              <div>
                <dt className="text-slate-400">Email &amp; Magic Link</dt>
                <dd className="mt-0.5 font-semibold text-white">
                  {(sbLiveStatus?.emailEnabled ?? supabaseConfig.emailEnabled) ? 'Enabled' : 'Disabled'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Google OAuth</dt>
                <dd className="mt-0.5 font-semibold text-white">
                  {(sbLiveStatus?.googleEnabled ?? supabaseConfig.googleEnabled) ? 'Enabled' : 'Enable in Supabase UI'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">PostgreSQL Schema</dt>
                <dd className="mt-0.5 font-semibold text-white">
                  {sbLiveStatus
                    ? sbLiveStatus.databaseReachable
                      ? `${sbLiveStatus.tableCounts?.users ?? 0} users · ${sbLiveStatus.tableCounts?.shipments ?? 0} shipments`
                      : 'Run SQL Migrations'
                    : providers.supabaseDatabaseConfigured
                      ? 'Service Key Ready'
                      : 'Env Pending'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">PKCE Redirect URI</dt>
                <dd className="mt-0.5 font-mono text-[11px] text-slate-200 truncate">
                  {typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '/auth/callback'}
                </dd>
              </div>
            </dl>

            <div className="pt-3 border-t border-white/10">
              <p className="text-slate-300 font-semibold mb-2">Supabase Storage Buckets</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {(sbLiveStatus?.buckets || [
                  { name: supabaseConfig.buckets.shipmentDocuments, exists: providers.supabaseStorageConfigured, public: false },
                  { name: supabaseConfig.buckets.transporterDocuments, exists: providers.supabaseStorageConfigured, public: false },
                  { name: supabaseConfig.buckets.podDeliveries, exists: providers.supabaseStorageConfigured, public: false },
                  { name: supabaseConfig.buckets.companyLogos, exists: providers.supabaseStorageConfigured, public: true },
                ]).map((b) => (
                  <div key={b.name} className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-[11px] text-white truncate">{b.name}</p>
                      <p className="text-[10px] text-slate-400">{b.public ? 'Public' : 'Private'}</p>
                    </div>
                    <StatusText label={b.exists ? 'Ready' : 'Missing'} tone={b.exists ? 'success' : 'warning'} />
                  </div>
                ))}
              </div>
            </div>

            {sbLiveStatus?.message && (
              <p className="text-[11px] text-[#FF6B00] font-mono pt-1">{sbLiveStatus.message}</p>
            )}
          </div>
        </SectionCard>
      )}

      {/* Provision User Modal */}
      <Modal open={newUserOpen} onClose={() => setNewUserOpen(false)} title="Provision Platform User Account">
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Full Name" required><input className="bcl-input" value={uName} onChange={(e) => setUName(e.target.value)} required /></FormField>
            <FormField label="Email" required><input type="email" className="bcl-input" value={uEmail} onChange={(e) => setUEmail(e.target.value)} required /></FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Role" required>
              <select className="bcl-input" value={uRole} onChange={(e) => setURole(e.target.value as UserRole)}>
                {ALL_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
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
          {uRole === 'TRANSPORTER_ADMIN' && (
            <FormField label="Linked Transporter Company" required>
              <select className="bcl-input" value={uTransporterId} onChange={(e) => setUTransporterId(e.target.value)} required>
                <option value="">Select transporter...</option>
                {transporters.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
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
          {uRole === 'CLEARING_AGENT' && (
            <FormField label="Linked Clearing Agent Firm" required>
              <select className="bcl-input" value={uAgentId} onChange={(e) => setUAgentId(e.target.value)} required>
                <option value="">Select clearing agent...</option>
                {agents.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </FormField>
          )}

          <FormField label="Initial Password" required hint="Min 10 chars with uppercase, lowercase, number, and symbol.">
            <input type="password" className="bcl-input" value={uPass} onChange={(e) => setUPass(e.target.value)} required />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewUserOpen(false)}>Cancel</Button>
            <Button type="submit">Create User</Button>
          </div>
        </form>
      </Modal>

      <SupabaseAuthModal open={sbModalOpen} onClose={() => setSbModalOpen(false)} />
    </div>
  );
}
