import {
  ArrowLeftRight,
  Building2,
  Check,
  ChevronDown,
  FileCheck2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Mail,
  Plus,
  Truck,
  User,
  UserCheck,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { getHomePathForRole, useAuth, type WorkspacePersona } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { CORE_ROLE_LABELS, ROLE_LABELS } from '../lib/format';
import { AlertBanner, Button, FormField, Modal } from './ui';

function GoogleMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function getWorkspaceLabel(w: WorkspacePersona): string {
  if (w.role === 'CUSTOMER') return w.customerName || w.name;
  if (w.role === 'DRIVER') return w.driverProfileName || w.name;
  if (w.role === 'TRANSPORTER_ADMIN') return w.transporterName || w.name;
  if (w.role === 'CLEARING_AGENT') return w.clearingAgentName || w.name;
  return w.name;
}

function getWorkspaceSubtitle(w: WorkspacePersona): string {
  if (w.role === 'CUSTOMER') return `Customer · ${w.name}`;
  if (w.role === 'DRIVER') return 'Driver Portal';
  return ROLE_LABELS[w.role] || w.role;
}

export function SupabaseAuthModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    supabaseConfig,
    loginWithSupabase,
    registerWithSupabase,
    loginWithGoogle,
    sendMagicLink,
    sendPasswordReset,
    login,
  } = useAuth();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'signin' | 'signup' | 'magic' | 'reset'>('signin');
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('+256');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [oauthSubmitting, setOauthSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setErr(null);
    setInfoMsg(null);
    setOauthSubmitting(true);
    try {
      await loginWithGoogle();
    } catch (error) {
      setErr(error instanceof Error ? error.message : 'Unable to start Google Sign-In.');
      setOauthSubmitting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErr(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      if (supabaseConfig.configured) {
        if (mode === 'magic') {
          await sendMagicLink(email);
          setInfoMsg(`Magic sign-in link sent to ${email}. Check your inbox to open your session.`);
          return;
        }
        if (mode === 'reset') {
          await sendPasswordReset(email);
          setInfoMsg(`Password reset instructions sent to ${email}.`);
          return;
        }
        if (mode === 'signup') {
          const res = await registerWithSupabase({
            name,
            email,
            password,
            companyName: companyName || undefined,
            phone: phone || undefined,
          });
          if (res.requiresEmailConfirmation || !res.user) {
            setInfoMsg(`Confirmation link sent to ${email}. Confirm your email, then sign in.`);
            setMode('signin');
            return;
          }
          onClose();
          navigate(getHomePathForRole(res.user.role), { replace: true });
          return;
        }
        const signedUser = await loginWithSupabase(email, password);
        onClose();
        navigate(getHomePathForRole(signedUser.role), { replace: true });
        return;
      }

      const signedUser = await login(email, password);
      onClose();
      navigate(getHomePathForRole(signedUser.role), { replace: true });
    } catch (error) {
      setErr(
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'Authentication failed.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={supabaseConfig.configured ? 'Cloud Account Sign In' : 'Operations & Partner Sign In'}
      subtitle={
        supabaseConfig.configured
          ? 'Sign in with Google, Email & Password, or Magic Link'
          : 'Sign in with your registered staff, customer, driver, or partner account'
      }
    >
      <div className="space-y-4">
        {supabaseConfig.configured && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={oauthSubmitting || !supabaseConfig.googleEnabled}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-2xl border border-black/15 bg-white hover:bg-[#F3F6FA] text-xs font-semibold text-[#0B1A2E] transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
            >
              <GoogleMark />
              {oauthSubmitting ? 'Redirecting to Google...' : 'Continue with Google'}
            </button>
            {!supabaseConfig.googleEnabled && (
              <p className="text-[11px] text-slate-500 text-center">
                Google Sign-In is disabled in cloud authentication settings.
              </p>
            )}
          </div>
        )}

        {supabaseConfig.configured && (
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#E9EFF7] rounded-full w-fit">
            {(
              [
                { id: 'signin', label: 'Sign In' },
                { id: 'signup', label: 'Create Account' },
                { id: 'magic', label: 'Magic Link' },
                { id: 'reset', label: 'Reset Password' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setErr(null);
                  setInfoMsg(null);
                }}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-colors ${
                  mode === tab.id ? 'bg-[#0B1A2E] text-[#FF6B00]' : 'text-slate-600'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        <AlertBanner type="error" message={err} onClose={() => setErr(null)} />
        <AlertBanner type="success" message={infoMsg} onClose={() => setInfoMsg(null)} />

        <form onSubmit={handleSubmit} className="space-y-4">
          {supabaseConfig.configured && mode === 'signup' && (
            <>
              <div className="grid sm:grid-cols-2 gap-3">
                <FormField label="Full Name" required>
                  <input className="bcl-input" value={name} onChange={(e) => setName(e.target.value)} required />
                </FormField>
                <FormField label="Phone (+256)">
                  <input className="bcl-input font-mono" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </FormField>
              </div>
              <FormField label="Company / Shipper Name (Optional)">
                <input
                  className="bcl-input"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  placeholder="Leave blank for individual account"
                />
              </FormField>
            </>
          )}

          <FormField label="Email Address" required>
            <input type="email" className="bcl-input" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </FormField>

          {mode !== 'magic' && mode !== 'reset' && (
            <FormField label="Password" required>
              <input
                type="password"
                className="bcl-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                required
              />
            </FormField>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="accent" disabled={submitting}>
              {mode === 'magic' || mode === 'reset' ? <Mail size={14} /> : <KeyRound size={14} />}
              {submitting
                ? 'Please wait...'
                : mode === 'magic'
                  ? 'Send Magic Link'
                  : mode === 'reset'
                    ? 'Send Reset Link'
                    : mode === 'signup'
                      ? 'Create Account'
                      : 'Sign In'}
            </Button>
          </div>
        </form>
      </div>
    </Modal>
  );
}

export function WorkspaceSwitcher({
  variant = 'dark',
  compact = false,
}: {
  variant?: 'dark' | 'light' | 'sidebar';
  compact?: boolean;
}) {
  const {
    user,
    workspaces,
    allowDemoWorkspaces,
    logout,
    switchWorkspace,
  } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const handleSelect = async (w: WorkspacePersona) => {
    setSwitching(true);
    try {
      const switched = await switchWorkspace(w.id);
      setOpen(false);
      navigate(getHomePathForRole(switched.role), { replace: true });
    } finally {
      setSwitching(false);
    }
  };

  const internalWs = workspaces.filter((w) => ['SUPER_ADMIN', 'OPERATIONS', 'MANAGEMENT', 'FINANCE', 'CLEARING_AGENT'].includes(w.role));
  const transporterWs = workspaces.filter((w) => w.role === 'TRANSPORTER_ADMIN');
  const customerWs = workspaces.filter((w) => w.role === 'CUSTOMER');
  const driverWs = workspaces.filter((w) => w.role === 'DRIVER');

  const currentOrg =
    user?.customerName || user?.transporterName || user?.clearingAgentName || user?.name || 'Operations';

  const triggerClass =
    variant === 'sidebar'
      ? 'w-full flex items-center justify-between gap-2 px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/15 text-xs font-medium text-white transition-colors'
      : variant === 'dark'
        ? 'inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 min-h-[36px] rounded-full bg-white/12 hover:bg-white/20 text-xs font-medium text-white whitespace-nowrap shrink-0 transition-colors'
        : 'inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 min-h-[36px] rounded-full bg-white border border-black/10 hover:bg-[#E6ECF4] text-xs font-medium text-[#0B1A2E] whitespace-nowrap shrink-0 transition-colors';

  const renderGroup = (title: string, Icon: typeof LayoutDashboard, list: WorkspacePersona[]) => {
    if (list.length === 0) return null;
    return (
      <div className="py-1.5">
        <p className="px-4 py-1 text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
          <Icon size={12} className="shrink-0" />
          <span>{title}</span>
        </p>
        {list.map((w) => {
          const active = w.id === user?.id;
          return (
            <button
              key={w.id}
              type="button"
              disabled={switching}
              onClick={() => handleSelect(w)}
              className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-2 text-xs transition-colors ${
                active ? 'bg-[#FF6B00]/25 text-[#0B1A2E] font-semibold' : 'text-slate-700 hover:bg-[#F3F6FA]'
              }`}
            >
              <div className="min-w-0">
                <p className="truncate">{getWorkspaceLabel(w)}</p>
                <p className="text-[11px] text-slate-500 font-normal truncate">{getWorkspaceSubtitle(w)}</p>
              </div>
              {active && <Check size={14} className="text-[#0B1A2E] shrink-0" />}
            </button>
          );
        })}
      </div>
    );
  };

  const accountDisplayName = user?.name || currentOrg;
  const accountRoleLabel = user ? CORE_ROLE_LABELS[user.role] || ROLE_LABELS[user.role] || user.role : '';

  if (!allowDemoWorkspaces) {
    if (!user) {
      return (
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className={triggerClass}
            aria-label="Sign In"
          >
            <KeyRound size={13} className="shrink-0" />
            <span>Sign In</span>
          </button>
          <SupabaseAuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
        </div>
      );
    }

    return (
      <div className="relative flex items-center gap-1.5 sm:gap-2 shrink-0" ref={wrapRef}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={triggerClass}
          aria-expanded={open}
          aria-label="Account menu"
          title={`${accountDisplayName} (${accountRoleLabel})`}
        >
          <User size={13} className="shrink-0" />
          <span className="truncate max-w-[96px] sm:max-w-[165px]">
            {compact ? 'Account' : accountDisplayName}
          </span>
          <ChevronDown size={13} className="shrink-0 opacity-80" />
        </button>

        {open && (
          <>
            <button
              type="button"
              aria-label="Close account menu"
              onClick={() => setOpen(false)}
              className="fixed inset-0 z-40 bg-[#0B1A2E]/40 sm:hidden"
            />
            <div
              className={`fixed inset-x-3 top-14 sm:inset-auto sm:absolute ${
                variant === 'sidebar'
                  ? 'sm:left-0 sm:bottom-12 sm:top-auto sm:w-72'
                  : 'sm:right-0 sm:top-11 sm:w-80'
              } bg-white text-[#0B1A2E] border border-black/[0.08] rounded-3xl shadow-2xl z-50 overflow-hidden`}
            >
              <div className="px-4 py-3.5 bg-[#F3F6FA] border-b border-slate-100 space-y-1">
                <p className="font-display text-sm font-bold text-[#0B1A2E] break-words">{user.name}</p>
                <p className="text-xs font-medium text-slate-600 break-words">
                  {accountRoleLabel} · {currentOrg}
                </p>
                <p className="text-[11px] font-mono text-slate-500 break-all">{user.email}</p>
              </div>
              <div className="p-2 space-y-1 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    navigate('/profile');
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-2xl hover:bg-[#F3F6FA] font-semibold text-[#0B1A2E] flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <User size={14} className="text-[#FF6B00] shrink-0" />
                  <span>My Profile &amp; Security</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setAuthModalOpen(true);
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-2xl hover:bg-[#F3F6FA] font-medium text-slate-700 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <KeyRound size={14} className="text-slate-500 shrink-0" />
                  <span>Switch / Sign In Another Account</span>
                </button>
                <div className="border-t border-slate-100 my-1" />
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    void logout().then(() => navigate('/login', { replace: true }));
                  }}
                  className="w-full text-left px-3 py-2.5 rounded-2xl hover:bg-red-50 font-semibold text-red-700 flex items-center gap-2.5 transition-colors cursor-pointer"
                >
                  <LogOut size={14} className="shrink-0" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          </>
        )}

        <SupabaseAuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
      </div>
    );
  }

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={triggerClass}
        aria-expanded={open}
        aria-label="Switch workspace"
      >
        <ArrowLeftRight size={13} className="shrink-0" />
        <span className="hidden min-[380px]:inline truncate max-w-[96px] sm:max-w-[180px]">
          {compact ? 'Portal' : currentOrg}
        </span>
        <ChevronDown size={13} className="shrink-0 opacity-80" />
      </button>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close portal switcher"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-[#0B1A2E]/40 sm:hidden"
          />
          <div
            className={`fixed inset-x-3 top-14 sm:inset-auto sm:absolute ${
              variant === 'sidebar'
                ? 'sm:left-0 sm:bottom-12 sm:top-auto sm:w-72'
                : 'sm:right-0 sm:top-11 sm:w-[21rem]'
            } bg-white text-[#0B1A2E] border border-black/[0.08] rounded-3xl shadow-2xl z-50 overflow-hidden max-h-[calc(100dvh-5rem)] flex flex-col`}
          >
            <div className="px-4 py-3 border-b border-slate-100 bg-[#F3F6FA] flex items-center justify-between gap-2 shrink-0">
              <p className="font-display text-xs font-bold text-[#0B1A2E]">Switch Account / Role</p>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setAuthModalOpen(true);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#0B1A2E] text-[#FF6B00] hover:opacity-90 shrink-0"
              >
                <KeyRound size={11} />
                Sign In
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain divide-y divide-slate-100">
              {renderGroup('Operations Staff', LayoutDashboard, internalWs)}
              {renderGroup('Transporters', Truck, transporterWs)}
              {renderGroup('Customers', Building2, customerWs)}
              {renderGroup('Drivers', UserCheck, driverWs)}
            </div>
          </div>
        </>
      )}

      <SupabaseAuthModal open={authModalOpen} onClose={() => setAuthModalOpen(false)} />
    </div>
  );
}
