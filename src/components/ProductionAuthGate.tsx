import { ArrowRight, KeyRound, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { BrandMark } from './BrandMark';
import { AlertBanner, Button, FormField } from './ui';

const APPROVED_SUPER_ADMIN_EMAILS = new Set([
  'anthonykuc8@gmail.com',
  'tonytesla111@gmail.com',
  'arnoldbainz21@gmail.com',
]);

function isApprovedSuperAdminEmail(email: string): boolean {
  return APPROVED_SUPER_ADMIN_EMAILS.has(email.trim().toLowerCase());
}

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

export function ProductionAuthGate() {
  const {
    branding,
    needsSetup: _needsSetup,
    setupInitialAdmin,
    supabaseConfig,
    login,
    loginWithSupabase,
    registerWithSupabase,
    loginWithGoogle,
    sendMagicLink,
    sendPasswordReset,
    registerCustomer,
    getHomePath,
    logout,
  } = useAuth();
  const navigate = useNavigate();
  const isAdminRoute = typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/admin';
  // Do not expose public first-admin bootstrap until the owner explicitly authorizes the admin identity.
  const needsSetup = false;
  const [mode, setMode] = useState<'login' | 'register' | 'magic' | 'reset'>('login');
  const [submitting, setSubmitting] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Login / Setup fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+256');
  const [companyName, setCompanyName] = useState('');
  const [city, setCity] = useState('Kampala');

  const handleGoogleSignIn = async () => {
    setError(null);
    setInfoMsg(null);
    setOauthLoading(true);
    try {
      await loginWithGoogle(isAdminRoute ? '/admin' : undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start Google Sign-In.');
      setOauthLoading(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      if (needsSetup) {
        const signed = await setupInitialAdmin({ name, email, password, phone: phone || undefined });
        navigate(getHomePath(signed.role), { replace: true });
      } else if (supabaseConfig.configured) {
        if (mode === 'magic') {
          await sendMagicLink(email);
          setInfoMsg(`Magic sign-in link sent to ${email}. Open the email link to enter your portal.`);
          return;
        }
        if (mode === 'reset') {
          await sendPasswordReset(email);
          setInfoMsg(`Password reset instructions sent to ${email}.`);
          return;
        }
        if (mode === 'register') {
          const res = await registerWithSupabase({
            companyName,
            name,
            email,
            phone,
            password,
            city,
          });
          if (res.requiresEmailConfirmation || !res.user) {
            setInfoMsg(`Verification email sent to ${email}. Confirm your address, then sign in.`);
            setMode('login');
          } else {
            navigate(getHomePath(res.user.role), { replace: true });
          }
          return;
        }
        let signed: Awaited<ReturnType<typeof loginWithSupabase>>;
        if (isAdminRoute || isApprovedSuperAdminEmail(email)) {
          // Older Bainz administrator accounts are verified by the Bainz API,
          // while newer accounts may authenticate through Supabase. Try both
          // providers, but never enter the admin workspace without a server-
          // returned SUPER_ADMIN role.
          try {
            signed = await loginWithSupabase(email, password);
          } catch {
            signed = await login(email, password);
          }

          if (signed.role !== 'SUPER_ADMIN') {
            await logout();
            try {
              signed = await login(email, password);
            } catch {
              throw new Error('This account could not be verified as a Bainz Super Administrator. Check the administrator email and password, or ask the system owner to authorize the account.');
            }
          }
          if (signed.role !== 'SUPER_ADMIN') {
            await logout();
            throw new Error('This email is not authorized as a Bainz Super Administrator. Use an approved administrator email.');
          }
          navigate('/operations', { replace: true });
        } else {
          const signed = await loginWithSupabase(email, password);
          navigate(getHomePath(signed.role), { replace: true });
        }
      } else if (mode === 'register') {
        const signed = await registerCustomer({ companyName, name, email, phone, password, city });
        navigate(getHomePath(signed.role), { replace: true });
      } else {
        const signed = await login(email, password);
        const adminLogin = isAdminRoute || isApprovedSuperAdminEmail(email);
        if (adminLogin && signed.role !== 'SUPER_ADMIN') {
          await logout();
          throw new Error('This email is not authorized as a Bainz Super Administrator. Use an approved administrator email.');
        }
        if (adminLogin) {
          navigate('/operations', { replace: true });
        } else {
          navigate(getHomePath(signed.role), { replace: true });
        }
      }
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Authentication failed. Check your details and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };



  return (
    <div className="min-h-screen bg-[#F3F6FA] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-black/[0.08] rounded-3xl shadow-xl overflow-hidden">
        <div className="bg-[#0B1A2E] text-white p-6 flex items-center gap-3.5">
          <BrandMark logoUrl={branding.logoUrl} companyName={branding.companyName} size="lg" />
          <div className="min-w-0">
            <h1 className="font-display font-bold text-base truncate">{branding.companyName}</h1>
            <p className="text-xs text-slate-400">
              {needsSetup
                ? 'Initial Super Administrator Setup'
                : mode === 'register'
                  ? 'Customer Portal Registration'
                  : mode === 'magic'
                    ? 'Passwordless Magic Link Sign In'
                    : mode === 'reset'
                      ? 'Reset Account Password'
                      : isAdminRoute ? 'Super Administrator Sign In' : 'Freight Operations & Partner Sign In'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <AlertBanner type="error" message={error} onClose={() => setError(null)} />
          <AlertBanner type="success" message={infoMsg} onClose={() => setInfoMsg(null)} />

          {!needsSetup && supabaseConfig.configured && (mode === 'login' || mode === 'register') && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={oauthLoading || !supabaseConfig.googleEnabled}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-2xl border border-black/15 bg-white hover:bg-[#F3F6FA] text-xs font-semibold text-[#0B1A2E] transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                <GoogleMark />
                {oauthLoading ? 'Redirecting to Google...' : 'Continue with Google'}
              </button>
              {!supabaseConfig.googleEnabled && (
                <p className="text-[11px] text-slate-500 text-center">
                  Google Sign-In is currently disabled in authentication provider settings.
                </p>
              )}
              <div className="relative py-1">
                <div className="absolute inset-0 flex items-center">
                  <span className="w-full border-t border-slate-200" />
                </div>
                <div className="relative flex justify-center text-[11px] uppercase">
                  <span className="bg-white px-2.5 text-slate-400 font-medium">or continue with email</span>
                </div>
              </div>
            </div>
          )}

          {mode === 'register' && !needsSetup && (
            <FormField label="Company Name" required>
              <input className="bcl-input" value={companyName} onChange={(e) => setCompanyName(e.target.value)} required />
            </FormField>
          )}

          {(needsSetup || mode === 'register') && (
            <div className="grid sm:grid-cols-2 gap-3">
              <FormField label="Full Name" required>
                <input className="bcl-input" value={name} onChange={(e) => setName(e.target.value)} required />
              </FormField>
              <FormField label="Phone" required={mode === 'register'}>
                <input
                  className="bcl-input font-mono"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required={mode === 'register'}
                />
              </FormField>
            </div>
          )}

          {mode === 'register' && !needsSetup && (
            <FormField label="City">
              <input className="bcl-input" value={city} onChange={(e) => setCity(e.target.value)} />
            </FormField>
          )}

          {!needsSetup && mode === 'login' && (
            <p className="rounded-xl border border-slate-100 bg-[#F3F6FA] p-3 text-xs leading-relaxed text-slate-600">{isAdminRoute ? 'Restricted access: only approved Bainz Super Administrator accounts can enter the administration workspace.' : 'Sign in with your Bainz staff, customer, driver, or partner account. New customers can register a portal account below.'}</p>
          )}

          <FormField label="Email Address" required>
            <input type="email" className="bcl-input" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </FormField>

          {mode !== 'magic' && mode !== 'reset' && (
            <FormField
              label="Password"
              required
              hint={
                needsSetup || mode === 'register'
                  ? 'Min 10 characters with uppercase, lowercase, number, and symbol.'
                  : undefined
              }
            >
              <input
                type="password"
                className="bcl-input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </FormField>
          )}

          <Button type="submit" variant="accent" className="w-full" disabled={submitting}>
            {needsSetup ? (
              <>
                <ShieldCheck size={15} /> {submitting ? 'Creating Admin...' : 'Initialize Super Admin'}
              </>
            ) : mode === 'magic' ? (
              <>
                <Mail size={15} /> {submitting ? 'Sending Link...' : 'Send Magic Sign-In Link'}
              </>
            ) : mode === 'reset' ? (
              <>
                <Mail size={15} /> {submitting ? 'Sending Reset...' : 'Send Password Reset Email'}
              </>
            ) : mode === 'register' ? (
              <>
                <UserPlus size={15} /> {submitting ? 'Registering...' : 'Create Customer Account'}
              </>
            ) : (
              <>
                <KeyRound size={15} /> {submitting ? 'Signing In...' : 'Sign In'}
              </>
            )}
          </Button>

          {!needsSetup && (
            <div className="pt-2 border-t border-slate-100 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {!isAdminRoute && <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setInfoMsg(null);
                    setMode(mode === 'login' ? 'register' : 'login');
                  }}
                  className="font-semibold text-[#0B1A2E] hover:underline cursor-pointer"
                >
                  {mode === 'login' ? 'New customer? Register account' : 'Already have an account? Sign in'}
                </button>}
                <div className="flex items-center gap-3">
                  <Link to="/" className="text-slate-600 hover:text-[#0B1A2E] font-medium">
                    Public Overview
                  </Link>
                  <Link to="/track" className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0B1A2E] font-medium">
                    Track Cargo <ArrowRight size={12} />
                  </Link>
                </div>
              </div>
              {supabaseConfig.configured && !isAdminRoute && (
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setInfoMsg(null);
                      setMode(mode === 'magic' ? 'login' : 'magic');
                    }}
                    className="hover:text-[#0B1A2E] font-medium cursor-pointer"
                  >
                    {mode === 'magic' ? 'Use password instead' : 'Sign in via Magic Link'}
                  </button>
                  <span>&middot;</span>
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setInfoMsg(null);
                      setMode(mode === 'reset' ? 'login' : 'reset');
                    }}
                    className="hover:text-[#0B1A2E] font-medium cursor-pointer"
                  >
                    {mode === 'reset' ? 'Back to Sign In' : 'Forgot password?'}
                  </button>
                </div>
              )}
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
