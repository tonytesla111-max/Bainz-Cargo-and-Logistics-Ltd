import { useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Compass, Package, ShieldCheck, Truck } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import { BrandMark } from '../components/BrandMark';
import { Button } from '../components/ui';
import { useAuth } from '../context/AuthContext';

interface PublicSummary {
  totalShipments: number;
  activeShipments: number;
  deliveredShipments: number;
  delayedShipments: number;
}

export function PublicOperationsPage() {
  const { branding, user, getHomePath } = useAuth();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<PublicSummary | null>(null);
  const [trackingNumber, setTrackingNumber] = useState('');

  useEffect(() => {
    let active = true;
    api.get<{ summary: PublicSummary }>('/finance/analytics/public-dashboard')
      .then((result) => { if (active) setSummary(result.summary); })
      .catch(() => { if (active) setSummary(null); });
    return () => { active = false; };
  }, []);

  const metrics = [
    { label: 'Shipments handled', value: summary?.totalShipments, icon: Package },
    { label: 'Currently active', value: summary?.activeShipments, icon: Truck },
    { label: 'Successfully delivered', value: summary?.deliveredShipments, icon: CheckCircle2 },
    { label: 'Requiring attention', value: summary?.delayedShipments, icon: Compass },
  ];

  const companyName = branding.companyName || 'Bainz Cargo & Logistics Ltd';

  return (
    <main className="min-h-screen bg-[#F3F6FA] text-[#0B1A2E]">
      <header className="bg-[#0B1A2E] text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <BrandMark logoUrl={branding.logoUrl} companyName={companyName} size="lg" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{companyName}</p>
              <p className="text-xs text-slate-400">Cargo operations across East Africa</p>
            </div>
          </div>
          {user ? (
            <Link to={getHomePath(user.role)} className="shrink-0 rounded-full bg-[#FF6B00] px-4 py-2 text-xs font-bold text-[#0B1A2E] hover:bg-[#E65F00]">
              Open Workspace
            </Link>
          ) : (
            <Link to="/admin" className="shrink-0 rounded-full border border-white/25 px-4 py-2 text-xs font-semibold hover:bg-white/10">
              Admin Sign In
            </Link>
          )}
        </div>
      </header>

      <section className="mx-auto grid max-w-7xl gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[1.15fr_.85fr] lg:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-[.2em] text-[#E65F00]">Public Operations Dashboard</p>
          <h1 className="mt-4 max-w-3xl font-display text-4xl font-bold leading-tight tracking-tight sm:text-6xl">
            Moving cargo. Connecting East Africa.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-slate-600">
            Follow Bainz Cargo’s operational activity and track your consignment securely from one place.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#track" className="inline-flex items-center gap-2 rounded-full bg-[#FF6B00] px-6 py-3 text-sm font-bold text-[#0B1A2E] hover:bg-[#E65F00]">
              Track a shipment <ArrowRight size={16} />
            </a>
            <a href="#overview" className="inline-flex items-center rounded-full border border-slate-300 px-6 py-3 text-sm font-semibold hover:bg-white">
              View operations
            </a>
          </div>
        </div>

        <div id="track" className="rounded-[28px] bg-[#0B1A2E] p-6 text-white shadow-xl sm:p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FF6B00] text-[#0B1A2E]">
            <Package size={21} />
          </div>
          <h2 className="mt-5 text-2xl font-bold">Track your cargo</h2>
          <p className="mt-2 text-sm leading-6 text-slate-300">Enter the tracking number provided when your shipment was booked.</p>
          <form className="mt-6 space-y-3" onSubmit={(event) => {
            event.preventDefault();
            const code = trackingNumber.trim().toUpperCase();
            if (code) navigate('/track?code=' + encodeURIComponent(code));
          }}>
            <label htmlFor="tracking-number" className="sr-only">Tracking number</label>
            <input
              id="tracking-number"
              value={trackingNumber}
              onChange={(event) => setTrackingNumber(event.target.value)}
              placeholder="Enter tracking number"
              className="w-full rounded-xl border border-white/20 bg-white px-4 py-3 text-sm text-[#0B1A2E] outline-none focus:ring-2 focus:ring-[#FF6B00]"
            />
            <Button type="submit" variant="accent" className="w-full" disabled={!trackingNumber.trim()}>
              Track shipment <ArrowRight size={15} />
            </Button>
          </form>
          <p className="mt-4 text-[11px] text-slate-400">Public tracking displays shipment progress only, not private customer or billing records.</p>
        </div>
      </section>

      <section id="overview" className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
        <div className="mb-5 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[.18em] text-slate-500">Live overview</p>
            <h2 className="mt-1 text-2xl font-bold">Operations at a glance</h2>
          </div>
          <span className="hidden items-center gap-1.5 text-xs font-medium text-slate-500 sm:flex"><ShieldCheck size={14} /> Aggregate public information</span>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {metrics.map(({ label, value, icon: Icon }) => (
            <article key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F3F6FA] text-[#E65F00]"><Icon size={18} /></div>
              <p className="mt-5 font-display text-3xl font-bold tabular-nums">{value == null ? '—' : value.toLocaleString()}</p>
              <p className="mt-1 text-xs font-medium text-slate-500">{label}</p>
            </article>
          ))}
        </div>
        <div className="mt-8 flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-6 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-bold">Need access to your account?</h3>
            <p className="mt-1 text-sm text-slate-500">Customers, drivers, transport partners and staff: sign in here using the account assigned to your role.</p>
          </div>
          <Link to={user ? getHomePath(user.role) : '/login'} className="inline-flex shrink-0 items-center gap-2 text-sm font-bold text-[#B84B00] hover:underline">
            {user ? 'Go to your portal' : 'Sign in to your account'} <ArrowRight size={15} />
          </Link>
        </div>
      </section>
      <footer className="border-t border-slate-200 bg-white px-5 py-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} {companyName}. All rights reserved.
      </footer>
    </main>
  );
}
