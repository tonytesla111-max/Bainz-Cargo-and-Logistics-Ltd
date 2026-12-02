import { ArrowRight, KeyRound, ShieldCheck, UserPlus } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';
import { BrandMark } from './BrandMark';
import { AlertBanner, Button, FormField } from './ui';

export function ProductionAuthGate() {
  const { branding, needsSetup, login, setupInitialAdmin, registerCustomer } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Login / Setup fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+256');
  const [companyName, setCompanyName] = useState('');
  const [city, setCity] = useState('Kampala');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (needsSetup) {
        await setupInitialAdmin({ name, email, password, phone: phone || undefined });
      } else if (mode === 'register') {
        await registerCustomer({ companyName, name, email, phone, password, city });
      } else {
        await login(email, password);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Authentication failed. Check your details and try again.');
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
                  : 'Freight Operations & Partner Sign In'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <AlertBanner type="error" message={error} onClose={() => setError(null)} />

          {needsSetup && (
            <p className="text-xs text-slate-600 bg-[#F3F6FA] rounded-2xl p-3 border border-black/[0.05]">
              No platform accounts exist yet. Create your Super Administrator credentials to initialize the workspace.
            </p>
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
                <input className="bcl-input font-mono" value={phone} onChange={(e) => setPhone(e.target.value)} required={mode === 'register'} />
              </FormField>
            </div>
          )}

          {mode === 'register' && !needsSetup && (
            <FormField label="City">
              <input className="bcl-input" value={city} onChange={(e) => setCity(e.target.value)} />
            </FormField>
          )}

          <FormField label="Email Address" required>
            <input type="email" className="bcl-input" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </FormField>

          <FormField
            label="Password"
            required
            hint={
              needsSetup || mode === 'register'
                ? 'Min 10 characters with uppercase, lowercase, number, and symbol.'
                : undefined
            }
          >
            <input type="password" className="bcl-input" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </FormField>

          <Button type="submit" variant="accent" className="w-full" disabled={submitting}>
            {needsSetup ? (
              <>
                <ShieldCheck size={15} /> {submitting ? 'Creating Admin...' : 'Initialize Super Admin'}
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
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setMode(mode === 'login' ? 'register' : 'login');
                }}
                className="font-semibold text-[#0B1A2E] hover:underline cursor-pointer"
              >
                {mode === 'login' ? 'New customer? Register account' : 'Already have an account? Sign in'}
              </button>
              <Link to="/track" className="inline-flex items-center gap-1 text-slate-600 hover:text-[#0B1A2E] font-medium">
                Track Cargo <ArrowRight size={12} />
              </Link>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
