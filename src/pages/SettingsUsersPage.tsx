import { Building2, KeyRound, Plus, Shield, Upload, UserCheck, Users } from 'lucide-react';
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertBanner,
  Button,
  EmptyState,
  FormField,
  Modal,
  PageHeader,
  SectionCard,
  SkeletonTable,
  StatusText,
} from '../components/ui';
import { useAuth, type UserRole } from '../context/AuthContext';
import { api } from '../lib/api';
import { formatDateEAT } from '../lib/format';

interface UserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string | null;
  isActive: number;
  mustChangePassword: number;
  companyId?: string | null;
  companyName?: string | null;
  createdAt: string;
}

interface CompanyOption {
  id: string;
  name: string;
  type: string;
}

const ROLE_OPTIONS: Array<{ value: UserRole; label: string }> = [
  { value: 'SUPER_ADMIN', label: 'Super Administrator' },
  { value: 'ADMIN', label: 'Administrator' },
  { value: 'MANAGER', label: 'Operations / Finance Manager' },
  { value: 'OPERATOR', label: 'Dispatch Operator' },
  { value: 'VIEWER', label: 'Executive Viewer (Read-Only)' },
  { value: 'TRANSPORTER', label: 'Partner Transporter (Company-Scoped)' },
];

type SettingsTab = 'company' | 'users' | 'security';

export default function SettingsUsersPage() {
  const { user, settings, isAdmin, refreshSettings, refreshUser } = useAuth();
  const adminAccess = isAdmin();

  const [tab, setTab] = useState<SettingsTab>(adminAccess ? 'company' : 'security');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Company Settings Form
  const [companyForm, setCompanyForm] = useState({
    companyName: settings.companyName || 'Bainz Cargo & Logistics Ltd',
    address: settings.address || '',
    phone: settings.phone || '',
    secondaryPhone: settings.secondaryPhone || '',
    email: settings.email || '',
    website: settings.website || '',
    registrationNo: settings.registrationNo || '',
    tin: settings.tin || '',
    defaultCurrency: settings.defaultCurrency || 'UGX',
    timezone: settings.timezone || 'Africa/Kampala',
    dateFormat: settings.dateFormat || 'DD/MM/YYYY',
    defaultVatRate: String(settings.defaultVatRate ?? 18),
    invoicePrefix: settings.invoicePrefix || 'BCL-INV',
    nextInvoiceSeq: String(settings.nextInvoiceSeq ?? 1001),
    trackingPrefix: settings.trackingPrefix || 'BCL',
    paymentInstructions: settings.paymentInstructions || '',
    invoiceTerms: settings.invoiceTerms || '',
    businessDocsNotes: settings.businessDocsNotes || '',
  });
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // Sync form when settings load
  useEffect(() => {
    setCompanyForm({
      companyName: settings.companyName || 'Bainz Cargo & Logistics Ltd',
      address: settings.address || '',
      phone: settings.phone || '',
      secondaryPhone: settings.secondaryPhone || '',
      email: settings.email || '',
      website: settings.website || '',
      registrationNo: settings.registrationNo || '',
      tin: settings.tin || '',
      defaultCurrency: settings.defaultCurrency || 'UGX',
      timezone: settings.timezone || 'Africa/Kampala',
      dateFormat: settings.dateFormat || 'DD/MM/YYYY',
      defaultVatRate: String(settings.defaultVatRate ?? 18),
      invoicePrefix: settings.invoicePrefix || 'BCL-INV',
      nextInvoiceSeq: String(settings.nextInvoiceSeq ?? 1001),
      trackingPrefix: settings.trackingPrefix || 'BCL',
      paymentInstructions: settings.paymentInstructions || '',
      invoiceTerms: settings.invoiceTerms || '',
      businessDocsNotes: settings.businessDocsNotes || '',
    });
  }, [settings]);

  // Users state
  const [users, setUsers] = useState<UserRow[]>([]);
  const [companies, setCompanies] = useState<CompanyOption[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);

  const [newUserForm, setNewUserForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'OPERATOR' as UserRole,
    companyId: '',
    password: '',
    mustChangePassword: true,
  });

  const [editUserForm, setEditUserForm] = useState({
    name: '',
    phone: '',
    role: 'OPERATOR' as UserRole,
    companyId: '',
    isActive: true,
  });

  // Password Change Form
  const [pwForm, setPwForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });

  const loadUsersAndCompanies = useCallback(async () => {
    if (!adminAccess) return;
    setLoadingUsers(true);
    try {
      const [uRes, cRes] = await Promise.all([
        api.get<{ data: UserRow[] }>('/users'),
        api.get<{ data: CompanyOption[] }>('/companies'),
      ]);
      setUsers(uRes.data || []);
      setCompanies(cRes.data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load user directory.');
    } finally {
      setLoadingUsers(false);
    }
  }, [adminAccess]);

  useEffect(() => {
    if (adminAccess) {
      loadUsersAndCompanies();
    }
  }, [adminAccess, loadUsersAndCompanies]);

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      await api.put('/settings', {
        ...companyForm,
        defaultVatRate: Number(companyForm.defaultVatRate || 0),
        nextInvoiceSeq: Number(companyForm.nextInvoiceSeq || 1001),
      });
      await refreshSettings();
      setSuccess('Company settings saved. Invoices and portal headers have been updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save company settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setError(null);
    setSuccess(null);
    try {
      const fd = new FormData();
      fd.append('logo', file);
      await api.upload('/settings/logo', fd);
      await refreshSettings();
      setSuccess('Company logo updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload logo.');
    } finally {
      setUploadingLogo(false);
      e.target.value = '';
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await api.post('/users', {
        name: newUserForm.name,
        email: newUserForm.email,
        phone: newUserForm.phone || null,
        role: newUserForm.role,
        companyId: newUserForm.companyId || null,
        password: newUserForm.password,
        mustChangePassword: newUserForm.mustChangePassword,
      });
      setShowCreateUser(false);
      setNewUserForm({
        name: '',
        email: '',
        phone: '',
        role: 'OPERATOR',
        companyId: '',
        password: '',
        mustChangePassword: true,
      });
      setSuccess('User account created.');
      await loadUsersAndCompanies();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create user.');
    } finally {
      setSaving(false);
    }
  };

  const openEditUser = (u: UserRow) => {
    setEditingUser(u);
    setEditUserForm({
      name: u.name,
      phone: u.phone || '',
      role: u.role,
      companyId: u.companyId || '',
      isActive: Boolean(u.isActive),
    });
  };

  const handleUpdateUser = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setSaving(true);
    setError(null);
    try {
      await api.put(`/users/${editingUser.id}`, {
        name: editUserForm.name,
        phone: editUserForm.phone || null,
        role: editUserForm.role,
        companyId: editUserForm.companyId || null,
        isActive: editUserForm.isActive,
      });
      setEditingUser(null);
      setSuccess('User permissions updated. Any revoked sessions have been invalidated.');
      await loadUsersAndCompanies();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user.');
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/auth/change-password', {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      await refreshUser();
      setSuccess('Password updated successfully. Your active session has been refreshed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Company Configuration & Access Control"
        subtitle="Configure Bainz Cargo & Logistics Ltd legal details, invoice defaults, RBAC user accounts, and password security."
        action={
          adminAccess && tab === 'users' ? (
            <Button onClick={() => setShowCreateUser(true)}>
              <Plus size={15} />
              Add Staff / Partner User
            </Button>
          ) : undefined
        }
      />

      {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}
      {success && <AlertBanner type="success" message={success} onClose={() => setSuccess(null)} />}
      {user?.mustChangePassword && (
        <AlertBanner
          type="warning"
          message="Your administrator requires you to change your initial password. Please update it under Account Security below."
        />
      )}

      {/* Tabs */}
      <div className="border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
        {adminAccess && (
          <button
            type="button"
            onClick={() => setTab('company')}
            className={`inline-flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === 'company'
                ? 'border-[#0F2942] text-[#0F2942]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Building2 size={15} />
            <span>Company Settings</span>
          </button>
        )}
        {adminAccess && (
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`inline-flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
              tab === 'users'
                ? 'border-[#0F2942] text-[#0F2942]'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Users size={15} />
            <span>Users &amp; Roles ({users.length})</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setTab('security')}
          className={`inline-flex items-center gap-2 pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
            tab === 'security'
              ? 'border-[#0F2942] text-[#0F2942]'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <KeyRound size={15} />
          <span>Account Security</span>
        </button>
      </div>

      {/* ── TAB 1: COMPANY SETTINGS ── */}
      {tab === 'company' && adminAccess && (
        <div className="space-y-6">
          <SectionCard
            title="Corporate Identity & Logo"
            subtitle="Enter official company contact, registration, and tax identification details as required for invoices and waybills. Leave blank until verified."
          >
            <div className="flex flex-wrap items-center gap-5 pb-6 mb-6 border-b border-slate-200">
              {settings.logoUrl ? (
                <img
                  src={settings.logoUrl}
                  alt={settings.companyName}
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-md object-contain border border-slate-200 bg-white p-1"
                />
              ) : (
                <div className="w-16 h-16 rounded-md bg-[#0F2942] text-white font-display font-bold text-xl flex items-center justify-center">
                  BC
                </div>
              )}
              <div>
                <p className="text-sm font-semibold text-slate-900">Company Logo</p>
                <p className="text-xs text-slate-500 mt-0.5">PNG, JPEG, or WebP (max 2 MB). Verified by file signature.</p>
                <label className="mt-2 inline-flex items-center gap-2 px-3 py-1.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-800 hover:bg-slate-50 cursor-pointer">
                  <Upload size={13} />
                  <span>{uploadingLogo ? 'Uploading...' : 'Upload Logo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleLogoUpload}
                    disabled={uploadingLogo}
                    className="hidden"
                  />
                </label>
              </div>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField label="Company Legal Name" required>
                  <input
                    type="text"
                    required
                    value={companyForm.companyName}
                    onChange={(e) => setCompanyForm({ ...companyForm, companyName: e.target.value })}
                    className="bcl-input"
                  />
                </FormField>
                <FormField label="Physical Office / Warehouse Address">
                  <input
                    type="text"
                    value={companyForm.address}
                    onChange={(e) => setCompanyForm({ ...companyForm, address: e.target.value })}
                    placeholder="Enter official Kampala office / yard address"
                    className="bcl-input"
                  />
                </FormField>
                <FormField label="Primary Telephone (+256)">
                  <input
                    type="text"
                    value={companyForm.phone}
                    onChange={(e) => setCompanyForm({ ...companyForm, phone: e.target.value })}
                    placeholder="+256 ..."
                    className="bcl-input"
                  />
                </FormField>
                <FormField label="Secondary Telephone (+256)">
                  <input
                    type="text"
                    value={companyForm.secondaryPhone}
                    onChange={(e) => setCompanyForm({ ...companyForm, secondaryPhone: e.target.value })}
                    placeholder="+256 ..."
                    className="bcl-input"
                  />
                </FormField>
                <FormField label="Official Email">
                  <input
                    type="email"
                    value={companyForm.email}
                    onChange={(e) => setCompanyForm({ ...companyForm, email: e.target.value })}
                    placeholder="Enter company email"
                    className="bcl-input"
                  />
                </FormField>
                <FormField label="Website">
                  <input
                    type="text"
                    value={companyForm.website}
                    onChange={(e) => setCompanyForm({ ...companyForm, website: e.target.value })}
                    placeholder="https://..."
                    className="bcl-input"
                  />
                </FormField>
                <FormField label="Company Registration Number">
                  <input
                    type="text"
                    value={companyForm.registrationNo}
                    onChange={(e) => setCompanyForm({ ...companyForm, registrationNo: e.target.value })}
                    placeholder="Enter official registration number"
                    className="bcl-input font-mono"
                  />
                </FormField>
                <FormField label="Tax Identification Number (TIN)">
                  <input
                    type="text"
                    value={companyForm.tin}
                    onChange={(e) => setCompanyForm({ ...companyForm, tin: e.target.value })}
                    placeholder="Enter company TIN"
                    className="bcl-input font-mono"
                  />
                </FormField>
              </div>

              <div className="pt-4 border-t border-slate-200">
                <h3 className="font-display text-sm font-semibold text-slate-900 mb-3">
                  Regional, Numbering &amp; Tax Defaults
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <FormField label="Default Currency">
                    <select
                      value={companyForm.defaultCurrency}
                      onChange={(e) => setCompanyForm({ ...companyForm, defaultCurrency: e.target.value })}
                      className="bcl-input"
                    >
                      <option value="UGX">UGX — Ugandan Shilling</option>
                      <option value="USD">USD — US Dollar</option>
                      <option value="KES">KES — Kenyan Shilling</option>
                      <option value="TZS">TZS — Tanzanian Shilling</option>
                      <option value="RWF">RWF — Rwandan Franc</option>
                    </select>
                  </FormField>
                  <FormField label="Timezone">
                    <input
                      type="text"
                      value={companyForm.timezone}
                      onChange={(e) => setCompanyForm({ ...companyForm, timezone: e.target.value })}
                      className="bcl-input font-mono"
                    />
                  </FormField>
                  <FormField label="Date Format">
                    <select
                      value={companyForm.dateFormat}
                      onChange={(e) => setCompanyForm({ ...companyForm, dateFormat: e.target.value })}
                      className="bcl-input"
                    >
                      <option value="DD/MM/YYYY">DD/MM/YYYY (Uganda Standard)</option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD (ISO)</option>
                    </select>
                  </FormField>
                  <FormField label="Default VAT Rate (%)">
                    <input
                      type="number"
                      min="0"
                      max="50"
                      step="0.5"
                      value={companyForm.defaultVatRate}
                      onChange={(e) => setCompanyForm({ ...companyForm, defaultVatRate: e.target.value })}
                      className="bcl-input font-mono"
                    />
                  </FormField>
                  <FormField label="Invoice Prefix">
                    <input
                      type="text"
                      value={companyForm.invoicePrefix}
                      onChange={(e) => setCompanyForm({ ...companyForm, invoicePrefix: e.target.value })}
                      className="bcl-input font-mono"
                    />
                  </FormField>
                  <FormField label="Next Invoice Sequence">
                    <input
                      type="number"
                      min="1"
                      value={companyForm.nextInvoiceSeq}
                      onChange={(e) => setCompanyForm({ ...companyForm, nextInvoiceSeq: e.target.value })}
                      className="bcl-input font-mono"
                    />
                  </FormField>
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField
                  label="Invoice Payment Instructions"
                  hint="Displayed on printed invoices (e.g. bank account, MTN MoMo / Airtel merchant code)."
                >
                  <textarea
                    rows={3}
                    value={companyForm.paymentInstructions}
                    onChange={(e) => setCompanyForm({ ...companyForm, paymentInstructions: e.target.value })}
                    placeholder="Enter official bank or Mobile Money settlement instructions"
                    className="bcl-input"
                  />
                </FormField>
                <FormField label="Invoice Terms & Conditions">
                  <textarea
                    rows={3}
                    value={companyForm.invoiceTerms}
                    onChange={(e) => setCompanyForm({ ...companyForm, invoiceTerms: e.target.value })}
                    placeholder="e.g. Payment due within 14 days of invoice date."
                    className="bcl-input"
                  />
                </FormField>
              </div>

              <FormField label="Business Documentation & Compliance Notes">
                <textarea
                  rows={2}
                  value={companyForm.businessDocsNotes}
                  onChange={(e) => setCompanyForm({ ...companyForm, businessDocsNotes: e.target.value })}
                  placeholder="Internal notes on clearing licences, transit bonds, or document retention policies"
                  className="bcl-input"
                />
              </FormField>

              <div className="flex justify-end">
                <Button type="submit" disabled={saving}>
                  {saving ? 'Saving Settings...' : 'Save Company Settings'}
                </Button>
              </div>
            </form>
          </SectionCard>
        </div>
      )}

      {/* ── TAB 2: USERS & ROLES ── */}
      {tab === 'users' && adminAccess && (
        <SectionCard
          title="Staff & Partner Accounts"
          subtitle="Role-based access control. Modifying a user's role or deactivating them immediately revokes active tokens."
          noPadding
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="px-4 py-3">Name &amp; Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Scoped Company</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3 text-right">Manage</th>
                </tr>
              </thead>
              {loadingUsers ? (
                <SkeletonTable rows={4} cols={6} />
              ) : users.length === 0 ? (
                <tbody>
                  <tr>
                    <td colSpan={6}>
                      <EmptyState title="No users found" description="Create staff or transporter portal accounts." />
                    </td>
                  </tr>
                </tbody>
              ) : (
                <tbody className="divide-y divide-slate-100 text-sm">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <p className="font-medium text-slate-900">{u.name}</p>
                        <p className="text-xs text-slate-500">{u.email}</p>
                        {u.phone && <p className="text-xs text-slate-400">{u.phone}</p>}
                      </td>
                      <td className="px-4 py-3 align-top text-xs font-medium text-slate-800">
                        {u.role.replace(/_/g, ' ')}
                      </td>
                      <td className="px-4 py-3 align-top text-xs text-slate-600">
                        {u.companyName || 'Internal Staff'}
                      </td>
                      <td className="px-4 py-3 align-top">
                        <StatusText
                          label={u.isActive ? 'Active' : 'Deactivated'}
                          tone={u.isActive ? 'success' : 'danger'}
                        />
                      </td>
                      <td className="px-4 py-3 align-top text-xs text-slate-500">{formatDateEAT(u.createdAt)}</td>
                      <td className="px-4 py-3 align-top text-right">
                        <Button size="sm" variant="secondary" onClick={() => openEditUser(u)}>
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              )}
            </table>
          </div>
        </SectionCard>
      )}

      {/* ── TAB 3: ACCOUNT SECURITY ── */}
      {tab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SectionCard title="Active Account Profile" subtitle="Your current session and assigned access level.">
            <dl className="space-y-3 text-sm">
              <div className="flex justify-between py-2 border-b border-slate-100">
                <dt className="text-slate-500">Full Name</dt>
                <dd className="font-medium text-slate-900">{user?.name}</dd>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <dt className="text-slate-500">Email</dt>
                <dd className="font-mono text-xs text-slate-900">{user?.email}</dd>
              </div>
              <div className="flex justify-between py-2 border-b border-slate-100">
                <dt className="text-slate-500">Assigned Role</dt>
                <dd className="inline-flex items-center gap-1.5 font-medium text-[#0F2942]">
                  <Shield size={14} />
                  {user?.role?.replace(/_/g, ' ')}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-500">Company Scope</dt>
                <dd className="text-slate-800">{user?.companyName || 'Bainz Cargo & Logistics Ltd (Internal)'}</dd>
              </div>
            </dl>
          </SectionCard>

          <SectionCard
            title="Change Password"
            subtitle="Requires at least 10 characters with uppercase, lowercase, number, and symbol."
          >
            <form onSubmit={handleChangePassword} className="space-y-4">
              <FormField label="Current Password" required>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  className="bcl-input"
                />
              </FormField>
              <FormField label="New Password" required>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  className="bcl-input"
                />
              </FormField>
              <FormField label="Confirm New Password" required>
                <input
                  type="password"
                  required
                  autoComplete="new-password"
                  value={pwForm.confirmPassword}
                  onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
                  className="bcl-input"
                />
              </FormField>
              <div className="flex justify-end">
                <Button type="submit" disabled={saving}>
                  <UserCheck size={15} />
                  {saving ? 'Updating...' : 'Update Password'}
                </Button>
              </div>
            </form>
          </SectionCard>
        </div>
      )}

      {/* ── MODAL: CREATE USER ── */}
      <Modal
        open={showCreateUser}
        onClose={() => setShowCreateUser(false)}
        title="Create Staff or Partner Account"
        subtitle="No default passwords are used. Assign a strong initial password and require change on first login."
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Full Name" required>
              <input
                type="text"
                required
                value={newUserForm.name}
                onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                className="bcl-input"
              />
            </FormField>
            <FormField label="Email Address" required>
              <input
                type="email"
                required
                value={newUserForm.email}
                onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                className="bcl-input"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Telephone (+256)">
              <input
                type="text"
                value={newUserForm.phone}
                onChange={(e) => setNewUserForm({ ...newUserForm, phone: e.target.value })}
                placeholder="+256 7XX XXX XXX"
                className="bcl-input"
              />
            </FormField>
            <FormField label="Role" required>
              <select
                value={newUserForm.role}
                onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value as UserRole })}
                className="bcl-input"
              >
                {ROLE_OPTIONS.filter((r) => user?.role === 'SUPER_ADMIN' || r.value !== 'SUPER_ADMIN').map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <FormField
            label="Partner Company Scope (Required for Transporter Role)"
            hint="Leave empty for internal Bainz Cargo & Logistics staff."
          >
            <select
              value={newUserForm.companyId}
              onChange={(e) => setNewUserForm({ ...newUserForm, companyId: e.target.value })}
              className="bcl-input"
            >
              <option value="">Internal Staff (Full Operational Access)</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.type})
                </option>
              ))}
            </select>
          </FormField>

          <FormField
            label="Initial Strong Password"
            required
            hint="Minimum 10 characters with uppercase, lowercase, number, and symbol."
          >
            <input
              type="password"
              required
              value={newUserForm.password}
              onChange={(e) => setNewUserForm({ ...newUserForm, password: e.target.value })}
              className="bcl-input"
            />
          </FormField>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={newUserForm.mustChangePassword}
              onChange={(e) => setNewUserForm({ ...newUserForm, mustChangePassword: e.target.checked })}
              className="rounded border-slate-300"
            />
            <span>Prompt user to change password after signing in</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowCreateUser(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Creating...' : 'Create User'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ── MODAL: EDIT USER ── */}
      <Modal
        open={Boolean(editingUser)}
        onClose={() => setEditingUser(null)}
        title={`Edit User — ${editingUser?.name || ''}`}
        subtitle="Changing role or deactivating immediately revokes active JWT sessions."
      >
        <form onSubmit={handleUpdateUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Full Name" required>
              <input
                type="text"
                required
                value={editUserForm.name}
                onChange={(e) => setEditUserForm({ ...editUserForm, name: e.target.value })}
                className="bcl-input"
              />
            </FormField>
            <FormField label="Telephone (+256)">
              <input
                type="text"
                value={editUserForm.phone}
                onChange={(e) => setEditUserForm({ ...editUserForm, phone: e.target.value })}
                className="bcl-input"
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Role" required>
              <select
                value={editUserForm.role}
                onChange={(e) => setEditUserForm({ ...editUserForm, role: e.target.value as UserRole })}
                className="bcl-input"
              >
                {ROLE_OPTIONS.filter((r) => user?.role === 'SUPER_ADMIN' || r.value !== 'SUPER_ADMIN').map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Partner Company Scope">
              <select
                value={editUserForm.companyId}
                onChange={(e) => setEditUserForm({ ...editUserForm, companyId: e.target.value })}
                className="bcl-input"
              >
                <option value="">Internal Staff</option>
                {companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={editUserForm.isActive}
              onChange={(e) => setEditUserForm({ ...editUserForm, isActive: e.target.checked })}
              disabled={editingUser?.id === user?.id}
              className="rounded border-slate-300"
            />
            <span>Account is active and permitted to sign in</span>
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditingUser(null)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
