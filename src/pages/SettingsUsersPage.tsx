import {
  ArrowLeft,
  Building2,
  Cloud,
  CloudUpload,
  Database,
  Edit3,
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
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { SupabaseAuthModal } from '../components/WorkspaceSwitcher';
import {
  AlertBanner,
  Button,
  FormField,
  Modal,
  PageHeader,
  SearchBar,
  SectionCard,
  StatusText,
  TabBar,
} from '../components/ui';
import { useAuth, type UserRole } from '../context/AuthContext';
import { api, ApiError, setStoredToken } from '../lib/api';
import { CORE_ROLE_LABELS, CURRENCIES, formatDate, ROLE_LABELS } from '../lib/format';
import { useRegisterTabCreateAction } from '../lib/tabAction';

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string | null;
  isActive: number;
  mustChangePassword?: number;
  createdAt?: string;
  customerId?: string | null;
  customerCode?: string | null;
  transporterId?: string | null;
  transporterVerificationStatus?: string | null;
  driverId?: string | null;
  clearingAgentId?: string | null;
  customerName?: string | null;
  transporterName?: string | null;
  clearingAgentName?: string | null;
  driverProfileName?: string | null;
}

const BUCKET_META: Record<string, { label: string; scope: string }> = {
  'shipment-documents': { label: 'Shipment Documents', scope: 'Private bucket (PDF / images)' },
  'transporter-documents': { label: 'Transporter Compliance Docs', scope: 'Private bucket (certificates)' },
  'pod-deliveries': { label: 'Delivery POD Signatures', scope: 'Private bucket (PNG / proof)' },
  'company-logos': { label: 'Company Logos', scope: 'Public branding bucket' },
};

function sanitizeCloudText(msg?: string | null): string {
  if (!msg) return '';
  return msg
    .replace(/Supabase Auth/gi, 'Cloud Auth')
    .replace(/Supabase Storage/gi, 'Cloud Storage')
    .replace(/Supabase/gi, 'Cloud');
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
  const { user, branding, hasRole, isInternalStaff, getHomePath, providers, supabaseConfig, logout, refreshSession, updateProfile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const companySectionRef = useRef<HTMLDivElement>(null);
  const securitySectionRef = useRef<HTMLDivElement>(null);

  const isSuperAdmin = hasRole('SUPER_ADMIN');
  const canManageUsers = hasRole('SUPER_ADMIN', 'MANAGEMENT');

  const [activeTab, setActiveTab] = useState<SettingsTabId>('account');
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [customers, setCustomers] = useState<RefOption[]>([]);
  const [drivers, setDrivers] = useState<RefOption[]>([]);
  const [transporters, setTransporters] = useState<RefOption[]>([]);
  const [clearingAgents, setClearingAgents] = useState<RefOption[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Self-service profile editing
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profilePhone, setProfilePhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Cloud auth modal & diagnostics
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

  // Edit user & reset password modal
  const [editUser, setEditUser] = useState<UserRow | null>(null);
  const [eName, setEName] = useState('');
  const [eEmail, setEEmail] = useState('');
  const [ePhone, setEPhone] = useState('');
  const [eRole, setERole] = useState<UserRole>('OPERATIONS');
  const [eCustomerId, setECustomerId] = useState('');
  const [eDriverId, setEDriverId] = useState('');
  const [eTransporterId, setETransporterId] = useState('');
  const [eClearingAgentId, setEClearingAgentId] = useState('');
  const [eNewPass, setENewPass] = useState('');
  const [eIsActive, setEIsActive] = useState(true);
  const [savingUser, setSavingUser] = useState(false);

  // Change password state
  const [curPw, setCurPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const checkCloudStatus = useCallback(async () => {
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
        message: err instanceof ApiError ? sanitizeCloudText(err.message) : 'Unable to check cloud sync and storage status.',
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
      setSuccess(sanitizeCloudText(res.message));
      await checkCloudStatus();
    } catch (err) {
      setError(err instanceof ApiError ? sanitizeCloudText(err.message) : 'Unable to verify storage buckets.');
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
      if (res.ok) setSuccess(sanitizeCloudText(res.message));
      else setError(sanitizeCloudText(res.message));
      await checkCloudStatus();
    } catch (err) {
      setError(err instanceof ApiError ? sanitizeCloudText(err.message) : 'Unable to sync database.');
    } finally {
      setSbSyncing(false);
    }
  };

  const loadAll = useCallback(async () => {
    if (!isInternalStaff) return;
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
  }, [canManageUsers, isInternalStaff]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (user && !editingProfile) {
      setProfileName(user.name || '');
      setProfilePhone(user.phone || '');
    }
  }, [user, editingProfile]);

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

    if (!isInternalStaff) {
      setActiveTab('account');
      return;
    }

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
  }, [searchParams, setSearchParams, canManageUsers, isInternalStaff]);

  useEffect(() => {
    if (location.hash === '#security') {
      setActiveTab('account');
      setTimeout(() => {
        securitySectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 140);
    }
  }, [location.hash]);

  useEffect(() => {
    if (isInternalStaff && activeTab === 'channels' && !sbLiveStatus && !sbChecking) {
      void checkCloudStatus();
    }
  }, [isInternalStaff, activeTab, sbLiveStatus, sbChecking, checkCloudStatus]);

  useRegisterTabCreateAction(
    activeTab === 'team' && canManageUsers
      ? { label: 'Add User', onTrigger: () => setNewUserOpen(true) }
      : null,
    [activeTab, canManageUsers]
  );

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!settings || savingSettings) return;
    setError(null);
    setSuccess(null);
    setSavingSettings(true);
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
        timezone: settings.timezone,
        dateFormat: settings.dateFormat,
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
    } finally {
      setSavingSettings(false);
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

  const openEditUser = (u: UserRow) => {
    setEditUser(u);
    setEName(u.name);
    setEEmail(u.email);
    setEPhone(u.phone || '');
    setERole(u.role);
    setECustomerId(u.customerId || '');
    setEDriverId(u.driverId || '');
    setETransporterId(u.transporterId || '');
    setEClearingAgentId(u.clearingAgentId || '');
    setENewPass('');
    setEIsActive(Boolean(u.isActive));
  };

  const handleEditUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editUser || savingUser) return;
    setError(null);
    setSuccess(null);
    setSavingUser(true);
    try {
      await api.put(`/users/${editUser.id}`, {
        name: eName,
        email: eEmail,
        phone: ePhone || null,
        role: eRole,
        isActive: eIsActive,
        customerId: eRole === 'CUSTOMER' ? eCustomerId || null : null,
        driverId: eRole === 'DRIVER' ? eDriverId || null : null,
        transporterId: eRole === 'TRANSPORTER_ADMIN' ? eTransporterId || null : null,
        clearingAgentId: eRole === 'CLEARING_AGENT' ? eClearingAgentId || null : null,
        ...(eNewPass.trim() ? { newPassword: eNewPass } : {}),
      });
      setEditUser(null);
      setENewPass('');
      setSuccess(`Updated account for ${eName}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update user details.');
    } finally {
      setSavingUser(false);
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

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (savingProfile) return;
    setError(null);
    setSuccess(null);
    setSavingProfile(true);
    try {
      await updateProfile({ name: profileName, phone: profilePhone.trim() || null });
      setEditingProfile(false);
      setSuccess('Your profile details have been updated.');
      if (canManageUsers) void loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update profile details.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (savingPassword) return;
    setError(null);
    setSuccess(null);
    setSavingPassword(true);
    try {
      const res = await api.post<{ message: string; token: string }>('/auth/change-password', {
        currentPassword: user?.hasLocalPassword === false ? '' : curPw,
        newPassword: newPw,
      });
      if (res.token) setStoredToken(res.token);
      setCurPw('');
      setNewPw('');
      await refreshSession();
      setSuccess(res.message || 'Your password has been updated.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to change password.');
    } finally {
      setSavingPassword(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      const roleName = CORE_ROLE_LABELS[u.role] || ROLE_LABELS[u.role] || u.role;
      const orgName = u.customerName || u.transporterName || u.clearingAgentName || u.driverProfileName || 'Bainz Staff';
      return [u.name, u.email, u.phone || '', roleName, orgName, u.customerCode || '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [users, userSearch]);

  const profileInitials =
    (user?.name || 'Operations Team')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'OT';

  const hasLocalPassword = user?.hasLocalPassword !== false;

  return (
    <div className="space-y-5">
      <PageHeader
        title={isInternalStaff ? 'Settings' : 'My Account & Profile'}
        subtitle={
          isInternalStaff
            ? 'Account security, company profile, user access control, and cloud configuration'
            : 'View your linked logistics profile, update contact details, and manage account security'
        }
        action={
          activeTab === 'team' && canManageUsers ? (
            <Button variant="accent" onClick={() => setNewUserOpen(true)}>
              <Plus size={15} /> Add User
            </Button>
          ) : isInternalStaff ? (
            <Button variant="secondary" onClick={() => setSbModalOpen(true)}>
              <KeyRound size={14} /> Account Sign In
            </Button>
          ) : (
            <Button variant="secondary" onClick={() => navigate(getHomePath(user?.role))}>
              <ArrowLeft size={14} /> Return to Portal
            </Button>
          )
        }
      />

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />
      <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />

      {isInternalStaff && (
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
      )}

      {/* TAB 1: ACCOUNT */}
      {activeTab === 'account' && (
        <div className="space-y-4">
          <SectionCard
            title="My Profile"
            icon={User}
            action={
              user && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setProfileName(user.name || '');
                      setProfilePhone(user.phone || '');
                      setEditingProfile((v) => !v);
                    }}
                  >
                    <Edit3 size={13} /> {editingProfile ? 'Cancel Edit' : 'Edit Profile'}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      void logout().then(() => navigate('/login', { replace: true }));
                    }}
                  >
                    <LogOut size={13} /> Sign Out
                  </Button>
                </div>
              )
            }
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-start gap-3.5 text-xs">
                <span className="w-12 h-12 rounded-full bg-[#FF6B00] text-[#0B1A2E] font-display font-bold text-sm flex items-center justify-center shrink-0">
                  {profileInitials}
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-display font-bold text-base text-[#0B1A2E] break-words">{user?.name || 'Operations Team'}</p>
                    <StatusText label={user?.isActive === false ? 'Inactive' : 'Active Account'} tone={user?.isActive === false ? 'danger' : 'success'} />
                  </div>
                  <p className="text-slate-700 font-medium break-words">
                    {user ? CORE_ROLE_LABELS[user.role] || ROLE_LABELS[user.role] : 'Staff'} ·{' '}
                    {user?.customerName || user?.transporterName || user?.clearingAgentName || user?.driverProfileName || branding.companyName}
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600 pt-0.5">
                    <span className="font-mono break-all">{user?.email || 'No email'}</span>
                    <span className="font-mono">{user?.phone || 'Phone not added'}</span>
                    <span>Sign-in: {hasLocalPassword ? 'Password & Cloud Auth' : 'Cloud Single Sign-On'}</span>
                    {user?.createdAt && <span>Member since {formatDate(user.createdAt)}</span>}
                  </div>
                </div>
              </div>

              {editingProfile && (
                <form onSubmit={handleSaveProfile} className="pt-3 border-t border-slate-100 grid sm:grid-cols-3 gap-3 items-end">
                  <FormField label="Full Name" required>
                    <input
                      className="bcl-input"
                      value={profileName}
                      onChange={(e) => setProfileName(e.target.value)}
                      minLength={2}
                      maxLength={100}
                      required
                    />
                  </FormField>
                  <FormField label="Phone Number">
                    <input
                      className="bcl-input font-mono"
                      value={profilePhone}
                      onChange={(e) => setProfilePhone(e.target.value)}
                      placeholder="+256 7XX XXX XXX"
                    />
                  </FormField>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" variant="accent" disabled={savingProfile}>
                      {savingProfile ? 'Saving...' : 'Save Profile'}
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setEditingProfile(false)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              )}

              {/* Role-specific linked organisation / partner profile details */}
              {user?.customerId && (
                <div className="rounded-2xl border border-slate-100 bg-[#F8FAFC] p-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Customer Organisation</p>
                    <p className="font-semibold text-[#0B1A2E] mt-0.5 break-words">{user.customerName || '—'}</p>
                    {user.customerCode && <p className="font-mono text-slate-500 mt-0.5">{user.customerCode}</p>}
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Organisation Contact</p>
                    <p className="font-mono text-slate-700 mt-0.5">{user.customerPhone || user.phone || '—'}</p>
                    {user.customerEmail && <p className="text-slate-500 break-all mt-0.5">{user.customerEmail}</p>}
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Location &amp; Billing</p>
                    <p className="text-slate-700 mt-0.5 break-words">
                      {[user.customerCity, user.customerCountry].filter(Boolean).join(', ') || '—'}
                      {user.customerBillingCurrency ? ` · ${user.customerBillingCurrency}` : ''}
                    </p>
                    {user.customerAddress && <p className="text-slate-500 break-words mt-0.5">{user.customerAddress}</p>}
                  </div>
                </div>
              )}

              {user?.transporterId && !user?.driverId && (
                <div className="rounded-2xl border border-slate-100 bg-[#F8FAFC] p-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Transporter Partner</p>
                    <p className="font-semibold text-[#0B1A2E] mt-0.5 break-words">{user.transporterName || '—'}</p>
                    <div className="mt-1">
                      <StatusText
                        label={
                          user.transporterVerificationStatus === 'VERIFIED'
                            ? 'Verified Partner'
                            : (user.transporterVerificationStatus || 'PENDING').replace(/_/g, ' ')
                        }
                        tone={user.transporterVerificationStatus === 'VERIFIED' ? 'success' : 'warning'}
                      />
                    </div>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Dispatch Contact</p>
                    <p className="font-mono text-slate-700 mt-0.5">{user.transporterPhone || user.phone || '—'}</p>
                    {user.transporterEmail && <p className="text-slate-500 break-all mt-0.5">{user.transporterEmail}</p>}
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Regions &amp; Corridors</p>
                    <p className="text-slate-700 mt-0.5 break-words">{user.transporterOperatingRegions || user.transporterCountry || '—'}</p>
                    {user.transporterAvailableRoutes && (
                      <p className="text-slate-500 break-words mt-0.5">{user.transporterAvailableRoutes}</p>
                    )}
                  </div>
                </div>
              )}

              {user?.driverId && (
                <div className="rounded-2xl border border-slate-100 bg-[#F8FAFC] p-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Driver Profile &amp; Fleet</p>
                    <p className="font-semibold text-[#0B1A2E] mt-0.5 break-words">{user.driverProfileName || user.name}</p>
                    <p className="text-slate-600 mt-0.5 break-words">{user.transporterName || 'Independent Fleet'}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Permit &amp; Vehicle</p>
                    <p className="font-mono text-slate-700 mt-0.5">
                      Licence: {user.driverLicenseNo || '—'}
                      {user.driverLicenseExpiry ? ` (Exp ${formatDate(user.driverLicenseExpiry)})` : ''}
                    </p>
                    <p className="font-mono text-slate-500 mt-0.5">Vehicle: {user.driverVehicleReg || 'Unassigned'}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Availability &amp; Contact</p>
                    <div className="mt-1">
                      <StatusText
                        label={(user.driverStatus || 'AVAILABLE').replace(/_/g, ' ')}
                        tone={user.driverStatus === 'ON_TRIP' ? 'info' : user.driverStatus === 'INACTIVE' ? 'danger' : 'success'}
                      />
                    </div>
                    <p className="font-mono text-slate-600 mt-1">{user.driverPhone || user.phone || '—'}</p>
                  </div>
                </div>
              )}

              {user?.clearingAgentId && (
                <div className="rounded-2xl border border-slate-100 bg-[#F8FAFC] p-4 grid sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Clearing Agency</p>
                    <p className="font-semibold text-[#0B1A2E] mt-0.5 break-words">{user.clearingAgentName || '—'}</p>
                    {user.clearingAgentLicenceNumber && (
                      <p className="font-mono text-slate-500 mt-0.5">Licence: {user.clearingAgentLicenceNumber}</p>
                    )}
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Agency Contact</p>
                    <p className="font-mono text-slate-700 mt-0.5">{user.clearingAgentPhone || user.phone || '—'}</p>
                    {user.clearingAgentEmail && <p className="text-slate-500 break-all mt-0.5">{user.clearingAgentEmail}</p>}
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Assigned Border Posts</p>
                    <p className="text-slate-700 mt-0.5 break-words">{user.clearingAgentBorderPosts || user.clearingAgentCountry || '—'}</p>
                  </div>
                </div>
              )}
            </div>
          </SectionCard>

          <div ref={securitySectionRef} id="security">
            <SectionCard
              title={hasLocalPassword ? 'Password & Security' : 'Set Account Password'}
              icon={KeyRound}
              subtitle={
                hasLocalPassword
                  ? 'Minimum 10 characters with uppercase, lowercase, number, and symbol'
                  : 'Your account currently uses single sign-on. Add a password below to enable email & password sign-in as well.'
              }
            >
              {user?.mustChangePassword && (
                <div className="mb-3">
                  <AlertBanner
                    type="warning"
                    message="Password update required: please set a new personal password for your account."
                  />
                </div>
              )}
              <form
                onSubmit={handleChangePassword}
                className={`grid gap-3 items-end max-w-2xl ${hasLocalPassword ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}
              >
                {hasLocalPassword && (
                  <FormField label="Current Password" required>
                    <input type="password" className="bcl-input" value={curPw} onChange={(e) => setCurPw(e.target.value)} required />
                  </FormField>
                )}
                <FormField label="New Password" required>
                  <input type="password" className="bcl-input" value={newPw} onChange={(e) => setNewPw(e.target.value)} minLength={10} required />
                </FormField>
                <Button type="submit" disabled={savingPassword}>
                  <KeyRound size={14} /> {savingPassword ? 'Saving...' : hasLocalPassword ? 'Update Password' : 'Set Password'}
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
                  <FormField label="Primary Telephone">
                    <input className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.phone || ''} onChange={(e) => setSettings({ ...settings, phone: e.target.value })} />
                  </FormField>
                  <FormField label="Secondary Telephone">
                    <input className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.secondaryPhone || ''} onChange={(e) => setSettings({ ...settings, secondaryPhone: e.target.value })} />
                  </FormField>
                  <FormField label="Official Email">
                    <input className="bcl-input" disabled={!isSuperAdmin} value={settings.email || ''} onChange={(e) => setSettings({ ...settings, email: e.target.value })} />
                  </FormField>
                  <FormField label="Website">
                    <input className="bcl-input" disabled={!isSuperAdmin} value={settings.website || ''} onChange={(e) => setSettings({ ...settings, website: e.target.value })} />
                  </FormField>
                  <FormField label="Timezone">
                    <select className="bcl-input" disabled={!isSuperAdmin} value={settings.timezone || 'Africa/Kampala'} onChange={(e) => setSettings({ ...settings, timezone: e.target.value })}>
                      <option value="Africa/Kampala">Africa/Kampala (EAT)</option>
                      <option value="Africa/Nairobi">Africa/Nairobi (EAT)</option>
                      <option value="Africa/Kigali">Africa/Kigali (CAT)</option>
                      <option value="Africa/Dar_es_Salaam">Africa/Dar es Salaam (EAT)</option>
                      <option value="Africa/Juba">Africa/Juba (CAT)</option>
                      <option value="UTC">UTC</option>
                    </select>
                  </FormField>
                  <FormField label="Date Format">
                    <select className="bcl-input" disabled={!isSuperAdmin} value={settings.dateFormat || 'DD/MM/YYYY'} onChange={(e) => setSettings({ ...settings, dateFormat: e.target.value })}>
                      <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                    </select>
                  </FormField>
                </div>

                <FormField label="Physical Office Address">
                  <input className="bcl-input" disabled={!isSuperAdmin} value={settings.address || ''} onChange={(e) => setSettings({ ...settings, address: e.target.value })} />
                </FormField>

                <div className="grid sm:grid-cols-5 gap-4">
                  <FormField label="Default Currency">
                    <select className="bcl-input" disabled={!isSuperAdmin} value={settings.defaultCurrency} onChange={(e) => setSettings({ ...settings, defaultCurrency: e.target.value })}>
                      {CURRENCIES.map((cur) => (
                        <option key={cur} value={cur}>{cur}</option>
                      ))}
                    </select>
                  </FormField>
                  <FormField label="Tracking Prefix">
                    <input className="bcl-input font-mono" disabled={!isSuperAdmin} value={settings.trackingPrefix || 'BCL'} onChange={(e) => setSettings({ ...settings, trackingPrefix: e.target.value })} />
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

                <div className="grid sm:grid-cols-2 gap-4">
                  <FormField label="Invoice Payment Instructions">
                    <textarea className="bcl-input min-h-[76px]" disabled={!isSuperAdmin} value={settings.paymentInstructions || ''} onChange={(e) => setSettings({ ...settings, paymentInstructions: e.target.value })} />
                  </FormField>
                  <FormField label="Invoice Terms & Conditions">
                    <textarea className="bcl-input min-h-[76px]" disabled={!isSuperAdmin} value={settings.invoiceTerms || ''} onChange={(e) => setSettings({ ...settings, invoiceTerms: e.target.value })} />
                  </FormField>
                </div>

                {isSuperAdmin && (
                  <div className="flex justify-end">
                    <Button type="submit" variant="accent" disabled={savingSettings}>
                      <ShieldCheck size={14} /> {savingSettings ? 'Saving...' : 'Save Settings'}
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
      {isInternalStaff && activeTab === 'team' && canManageUsers && (
        <SectionCard title="Team & User Access" icon={Users} noPadding>
          <div className="p-4 border-b border-slate-100 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#0B1A2E]">Choose the right account for each person</p>
                <p className="text-xs text-slate-500 mt-1">Create one named account per staff member or partner contact. External accounts must be linked to the correct customer, transporter, driver, or clearing agency record so access stays restricted to that organisation's work.</p>
              </div>
              <SearchBar
                value={userSearch}
                onChange={setUserSearch}
                placeholder="Search name, email, role, or org..."
                className="w-full sm:w-72 shrink-0"
                size="sm"
              />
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
            {filteredUsers.map((u) => (
              <div key={u.id} className="p-3.5 space-y-2 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 break-words">{u.name}</p>
                    <p className="text-slate-500 break-all">{u.email}</p>
                    {u.phone && <p className="font-mono text-slate-500 mt-0.5">{u.phone}</p>}
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <StatusText label={u.isActive ? 'Active' : 'Inactive'} tone={u.isActive ? 'success' : 'danger'} />
                    {Boolean(u.mustChangePassword) && <StatusText label="Reset Pending" tone="warning" />}
                  </div>
                </div>
                <p className="text-slate-600 break-words">
                  {CORE_ROLE_LABELS[u.role] || ROLE_LABELS[u.role] || u.role} ·{' '}
                  {u.customerName || u.transporterName || u.clearingAgentName || u.driverProfileName || 'Bainz Staff'}
                  {u.customerCode ? ` (${u.customerCode})` : ''}
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => openEditUser(u)}>
                    <Edit3 size={12} /> Edit
                  </Button>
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
                  <th className="px-4 py-2.5">Name, Email &amp; Phone</th>
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-4 py-2.5">Linked Profile</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5">
                      <p className="font-semibold text-slate-900 break-words">{u.name}</p>
                      <p className="text-slate-500 break-all">{u.email}</p>
                      {u.phone && <p className="font-mono text-[11px] text-slate-400">{u.phone}</p>}
                    </td>
                    <td className="px-4 py-2.5 font-medium text-[#0B1A2E]">
                      {CORE_ROLE_LABELS[u.role] || ROLE_LABELS[u.role] || u.role}
                    </td>
                    <td className="px-4 py-2.5 text-slate-600 break-words">
                      <p>{u.customerName || u.transporterName || u.clearingAgentName || u.driverProfileName || 'Bainz Staff'}</p>
                      {u.customerCode && <p className="font-mono text-[11px] text-slate-400">{u.customerCode}</p>}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex flex-col gap-1 items-start">
                        <StatusText label={u.isActive ? 'Active' : 'Inactive'} tone={u.isActive ? 'success' : 'danger'} />
                        {Boolean(u.mustChangePassword) && <StatusText label="Reset Pending" tone="warning" />}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Button size="sm" variant="secondary" onClick={() => openEditUser(u)}>
                          <Edit3 size={12} /> Edit
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => handleToggleUser(u)}>
                          {u.isActive ? 'Deactivate' : 'Activate'}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {/* TAB 4: CLOUD & STORAGE */}
      {isInternalStaff && activeTab === 'channels' && (
        <SectionCard
          title="Cloud Sync & File Storage"
          icon={Cloud}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" onClick={checkCloudStatus} disabled={sbChecking}>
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
              <p className="text-slate-500">Cloud Auth &amp; Database</p>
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
                  label={providers.supabaseStorageConfigured ? 'Cloud Storage' : 'Local Storage'}
                  tone={providers.supabaseStorageConfigured ? 'success' : 'info'}
                />
              </div>
            </div>
          </div>

          <div className="mt-4">
            <p className="text-xs font-semibold text-[#0B1A2E] mb-2">Configured Storage Buckets</p>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
              {(sbLiveStatus?.buckets || [
                { name: supabaseConfig.buckets.shipmentDocuments, exists: false, public: false },
                { name: supabaseConfig.buckets.transporterDocuments, exists: false, public: false },
                { name: supabaseConfig.buckets.podDeliveries, exists: false, public: false },
                { name: supabaseConfig.buckets.companyLogos, exists: false, public: true },
              ]).map((bucket) => {
                const meta = BUCKET_META[bucket.name];
                return (
                  <div key={bucket.name} className="rounded-xl border border-black/[0.06] bg-[#F8FAFC] p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#0B1A2E] break-words">{meta?.label || bucket.name}</span>
                      <StatusText
                        label={bucket.exists ? 'Ready' : 'Local / Pending'}
                        tone={bucket.exists ? 'success' : 'neutral'}
                      />
                    </div>
                    <p className="font-mono text-[11px] text-slate-500 break-all">{bucket.name}</p>
                    <p className="text-[11px] text-slate-500">{meta?.scope || (bucket.public ? 'Public bucket' : 'Private bucket')}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {sbLiveStatus?.tableCounts && (
            <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
              <span>Cloud Users: <strong className="font-mono text-[#0B1A2E]">{sbLiveStatus.tableCounts.users ?? 0}</strong></span>
              <span>Cloud Shipments: <strong className="font-mono text-[#0B1A2E]">{sbLiveStatus.tableCounts.shipments ?? 0}</strong></span>
              <span>Cloud Customers: <strong className="font-mono text-[#0B1A2E]">{sbLiveStatus.tableCounts.customers ?? 0}</strong></span>
            </div>
          )}

          {sbLiveStatus?.message && (
            <p className="text-xs text-slate-600 mt-3 font-mono">{sanitizeCloudText(sbLiveStatus.message)}</p>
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

      {/* Edit User & Reset Password Modal */}
      <Modal open={Boolean(editUser)} onClose={() => setEditUser(null)} title="Edit User & Reset Password">
        <form onSubmit={handleEditUser} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Full Name" required><input className="bcl-input" value={eName} onChange={(e) => setEName(e.target.value)} required /></FormField>
            <FormField label="Email" required><input type="email" className="bcl-input" value={eEmail} onChange={(e) => setEEmail(e.target.value)} required /></FormField>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <FormField label="Role" required>
              <select
                className="bcl-input"
                value={eRole}
                disabled={editUser?.role === 'SUPER_ADMIN' && !isSuperAdmin}
                onChange={(e) => setERole(e.target.value as UserRole)}
              >
                {CORE_ROLES.filter((r) => r !== 'SUPER_ADMIN' || isSuperAdmin || editUser?.role === 'SUPER_ADMIN').map((r) => (
                  <option key={r} value={r}>{CORE_ROLE_LABELS[r] || ROLE_LABELS[r]}</option>
                ))}
              </select>
            </FormField>
            <FormField label="Phone"><input className="bcl-input font-mono" value={ePhone} onChange={(e) => setEPhone(e.target.value)} /></FormField>
          </div>

          {eRole === 'CUSTOMER' && (
            <FormField label="Linked Customer Organization" required>
              <select className="bcl-input" value={eCustomerId} onChange={(e) => setECustomerId(e.target.value)} required>
                <option value="">Select customer...</option>
                {customers.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </FormField>
          )}
          {eRole === 'TRANSPORTER_ADMIN' && (
            <FormField label="Linked Transport Company" required>
              <select className="bcl-input" value={eTransporterId} onChange={(e) => setETransporterId(e.target.value)} required>
                <option value="">Select transport company...</option>
                {transporters.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </FormField>
          )}
          {eRole === 'CLEARING_AGENT' && (
            <FormField label="Linked Clearing Agency" required>
              <select className="bcl-input" value={eClearingAgentId} onChange={(e) => setEClearingAgentId(e.target.value)} required>
                <option value="">Select clearing agency...</option>
                {clearingAgents.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
              </select>
            </FormField>
          )}
          {eRole === 'DRIVER' && (
            <FormField label="Linked Driver Profile" required>
              <select className="bcl-input" value={eDriverId} onChange={(e) => setEDriverId(e.target.value)} required>
                <option value="">Select driver...</option>
                {drivers.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
              </select>
            </FormField>
          )}

          <div className="grid sm:grid-cols-2 gap-3 items-center">
            <FormField label="Reset Password (Optional)" hint="Leave blank to keep existing password.">
              <input type="password" className="bcl-input" value={eNewPass} onChange={(e) => setENewPass(e.target.value)} placeholder="New password (optional)" />
            </FormField>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[#0B1A2E] pt-5 cursor-pointer">
              <input type="checkbox" className="rounded border-slate-300" checked={eIsActive} onChange={(e) => setEIsActive(e.target.checked)} />
              <span>Account active</span>
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditUser(null)}>Cancel</Button>
            <Button type="submit" variant="accent" disabled={savingUser}>{savingUser ? 'Saving...' : 'Save Changes'}</Button>
          </div>
        </form>
      </Modal>

      <SupabaseAuthModal open={sbModalOpen} onClose={() => setSbModalOpen(false)} />
    </div>
  );
}
