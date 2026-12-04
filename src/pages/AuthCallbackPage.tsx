import { CheckCircle2, KeyRound, ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/BrandMark';
import { AlertBanner, Button, FormField } from '../components/ui';
import { getHomePathForRole, useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { updateSupabasePassword } from '../lib/supabase';

export function AuthCallbackPage() {
  const { branding, completeSupabaseCallback, logout } = useAuth();
  const navigate = useNavigate();
  const ranRef = useRef(false);

  const [status, setStatus] = useState<'loading' | 'recovery' | 'error' | 'done'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [targetPath, setTargetPath] = useState('/');

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;

    void (async () => {
      try {
        const result = await completeSupabaseCallback();
        if (result.nextPath === '/admin' && result.user.role !== 'SUPER_ADMIN') {
          await logout();
          throw new Error('This email is not authorized as a Bainz Super Administrator. Use an approved administrator email.');
        }
        // Super Administrators always enter the private workspace after OAuth,
        // even if the identity provider drops the requested /admin return path.
        // Never let an approved administrator fall through to the public home page.
        const destination = result.user.role === 'SUPER_ADMIN'
          ? '/operations'
          : (result.nextPath || getHomePathForRole(result.user.role));
        setTargetPath(destination);

        if (result.type === 'recovery') {
          setStatus('recovery');
          return;
        }

        setStatus('done');
        navigate(destination, { replace: true });
      } catch (err) {
        setError(
          err instanceof ApiError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Unable to complete sign-in callback.'
        );
        setStatus('error');
      }
    })();
  }, [completeSupabaseCallback, logout, navigate]);

  const handleSetRecoveryPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (newPassword.length < 10) {
      setError('Password must be at least 10 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setSavingPassword(true);
    try {
      await updateSupabasePassword(newPassword);
      setStatus('done');
      navigate(targetPath, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F6FA] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-black/[0.08] rounded-3xl shadow-xl overflow-hidden">
        <div className="bg-[#0B1A2E] text-white p-6 flex items-center gap-3.5">
          <BrandMark logoUrl={branding.logoUrl} companyName={branding.companyName} size="lg" />
          <div className="min-w-0">
            <h1 className="font-display font-bold text-base truncate">{branding.companyName}</h1>
            <p className="text-xs text-slate-400">Account Authentication Verification</p>
          </div>
        </div>

        <div className="p-6 space-y-4">
          {status === 'loading' && (
            <div className="py-6 text-center space-y-2">
              <div className="w-10 h-10 rounded-full border-2 border-[#0B1A2E] border-t-[#FF6B00] animate-spin mx-auto" />
              <p className="text-sm font-semibold text-[#0B1A2E]">Verifying your session...</p>
              <p className="text-xs text-slate-500">Syncing profile and workspace permissions.</p>
            </div>
          )}

          {status === 'done' && (
            <div className="py-6 text-center space-y-2">
              <CheckCircle2 size={32} className="text-emerald-600 mx-auto" />
              <p className="text-sm font-semibold text-[#0B1A2E]">Authenticated</p>
              <p className="text-xs text-slate-500">Redirecting to your workspace...</p>
            </div>
          )}

          {status === 'recovery' && (
            <form onSubmit={handleSetRecoveryPassword} className="space-y-4">
              <AlertBanner type="error" message={error} onClose={() => setError(null)} />
              <p className="text-xs text-slate-600 bg-[#F3F6FA] rounded-2xl p-3 border border-black/5">
                Enter a new password for your account, then continue directly to your portal.
              </p>
              <FormField label="New Password" required hint="Minimum 10 characters.">
                <input
                  type="password"
                  className="bcl-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  minLength={10}
                  required
                />
              </FormField>
              <FormField label="Confirm New Password" required>
                <input
                  type="password"
                  className="bcl-input"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  minLength={10}
                  required
                />
              </FormField>
              <div className="flex items-center justify-between gap-2">
                <Button type="button" variant="secondary" onClick={() => navigate(targetPath, { replace: true })}>
                  Skip for Now
                </Button>
                <Button type="submit" variant="accent" disabled={savingPassword}>
                  <KeyRound size={14} /> {savingPassword ? 'Updating...' : 'Save Password & Enter'}
                </Button>
              </div>
            </form>
          )}

          {status === 'error' && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-900 text-xs">
                <ShieldAlert size={18} className="shrink-0 text-red-600 mt-0.5" />
                <div>
                  <p className="font-semibold">Authentication could not be completed</p>
                  <p className="mt-0.5 text-red-700">{error}</p>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Link to="/track">
                  <Button variant="secondary">Public Track</Button>
                </Link>
                <Link to="/login">
                  <Button variant="accent">Return to Sign In</Button>
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
