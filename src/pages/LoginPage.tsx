import { ArrowRight, Compass, Lock, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertBanner, Button, FormField } from '../components/ui';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { settings, needsSetup, login, setupInitialAdmin } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+256 ');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      await setupInitialAdmin({
        name,
        email,
        password,
        phone: phone.trim() === '+256' ? undefined : phone.trim(),
      });
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete administrator setup.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-slate-50">
      {/* Left Brand Authority Panel */}
      <div className="bg-[#0F2942] text-white p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-3">
            {settings.logoUrl ? (
              <img
                src={settings.logoUrl}
                alt={settings.companyName}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-md object-contain bg-white p-1"
              />
            ) : (
              <div className="w-11 h-11 rounded-md bg-amber-600 text-white font-display font-bold text-lg flex items-center justify-center">
                BC
              </div>
            )}
            <div>
              <p className="font-display text-lg font-bold leading-tight">{settings.companyName}</p>
              <p className="text-xs text-slate-300">Uganda &amp; East Africa Freight Operations</p>
            </div>
          </div>

          <div className="mt-12 max-w-md space-y-4">
            <h1 className="font-display text-3xl lg:text-4xl font-bold leading-tight">
              Regional Cargo, Fleet &amp; Financial Control
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Manage domestic Uganda dispatches and East African cross-border corridors across Kampala, Entebbe,
              Mombasa, Nairobi, Kigali, Juba, and Dar es Salaam with full shipment traceability and UGX ledger control.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/15 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-300">
          <span>Currency: UGX · Timezone: Africa/Kampala (EAT)</span>
          <Link
            to="/track"
            className="inline-flex items-center gap-1.5 text-amber-300 hover:text-white font-medium"
          >
            <Compass size={14} /> Customer Public Tracking
          </Link>
        </div>
      </div>

      {/* Right Auth / First-Run Setup Form */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-7 sm:p-8 space-y-6">
          {needsSetup ? (
            <>
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-[#0F2942]">
                  <ShieldCheck size={15} /> First-Time Production Setup
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900">
                  Create Super Administrator Account
                </h2>
                <p className="text-xs text-slate-600">
                  Default credentials have been removed for security. Create your primary administrator login to unlock
                  the Bainz Cargo operations platform.
                </p>
              </div>

              {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}

              <form onSubmit={handleSetup} className="space-y-4">
                <FormField label="Full Name" required>
                  <input
                    type="text"
                    className="bcl-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Operations Director"
                    required
                  />
                </FormField>
                <FormField label="Work Email" required>
                  <input
                    type="email"
                    className="bcl-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@company.ug"
                    required
                  />
                </FormField>
                <FormField label="Telephone (+256)">
                  <input
                    type="tel"
                    className="bcl-input font-mono"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+256 7XX XXX XXX"
                  />
                </FormField>
                <FormField
                  label="Password"
                  required
                  hint="Minimum 8 characters with uppercase, lowercase, and a number."
                >
                  <input
                    type="password"
                    className="bcl-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    minLength={8}
                  />
                </FormField>
                <FormField label="Confirm Password" required>
                  <input
                    type="password"
                    className="bcl-input"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    minLength={8}
                  />
                </FormField>
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Creating Administrator...' : 'Complete Setup & Sign In'}
                  <ArrowRight size={15} />
                </Button>
              </form>
            </>
          ) : (
            <>
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-medium text-slate-600">
                  <Lock size={14} /> Authorized Staff &amp; Partner Portal
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900">Sign In to Operations</h2>
                <p className="text-xs text-slate-600">
                  Enter your assigned account credentials to access shipments, fleet, and UGX financials.
                </p>
              </div>

              {error && <AlertBanner type="error" message={error} onClose={() => setError(null)} />}

              <form onSubmit={handleLogin} className="space-y-4">
                <FormField label="Email Address" required>
                  <input
                    type="email"
                    className="bcl-input"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.ug"
                    required
                  />
                </FormField>
                <FormField label="Password" required>
                  <input
                    type="password"
                    className="bcl-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </FormField>
                <Button type="submit" className="w-full" disabled={submitting}>
                  {submitting ? 'Signing In...' : 'Sign In'}
                  <ArrowRight size={15} />
                </Button>
              </form>
            </>
          )}

          <div className="pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">Tracking a consignment?</span>
            <Link to="/track" className="font-medium text-[#0F2942] hover:underline">
              Open Public Tracking Portal →
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
