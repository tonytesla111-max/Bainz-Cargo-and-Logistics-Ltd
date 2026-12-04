import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, MapPinned, Package, RefreshCw } from 'lucide-react';
import { CorridorMap, type MapShipmentPoint } from '../components/CorridorMap';
import { AlertBanner, Button, KpiMetric, SectionCard } from '../components/ui';
import { api, ApiError } from '../lib/api';

interface MapDashboardData {
  summary: {
    totalShipments: number;
    activeShipments: number;
    deliveredShipments: number;
    delayedShipments: number;
  };
  activeMapPoints: MapShipmentPoint[];
}

export function LiveMapPage() {
  const [data, setData] = useState<MapDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMapData = () => {
    setLoading(true);
    setError(null);
    api.get<MapDashboardData>('/finance/analytics/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load live cargo map data.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMapData();
    const refresh = window.setInterval(loadMapData, 15000);
    return () => window.clearInterval(refresh);
  }, []);

  const summary = data?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[#FF6B00] text-xs font-bold uppercase tracking-[0.12em]">
            <MapPinned size={14} /> Operations intelligence
          </div>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0B1A2E]">Live Cargo Map</h1>
          <p className="mt-1 text-sm text-slate-500">Refreshes every 15 seconds. GPS pins require driver location-sharing consent; otherwise the map shows route corridors or recorded checkpoints, not a live vehicle position.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={loadMapData} disabled={loading}>
            <RefreshCw size={13} /> Refresh
          </Button>
          <Link to="/shipments">
            <Button variant="primary" size="sm">
              All shipments <ArrowRight size={13} />
            </Button>
          </Link>
        </div>
      </div>

      <AlertBanner type="error" message={error} onClose={() => setError(null)} />

      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        <KpiMetric label="Total shipments" value={loading ? '—' : summary?.totalShipments ?? 0} subtext="All recorded bookings" icon={Package} surface="light" />
        <KpiMetric label="Active shipments" value={loading ? '—' : summary?.activeShipments ?? 0} subtext="Currently moving" icon={MapPinned} surface="light" />
        <KpiMetric label="Delivered" value={loading ? '—' : summary?.deliveredShipments ?? 0} subtext="Completed deliveries" icon={Package} surface="light" />
        <KpiMetric label="Delayed" value={loading ? '—' : summary?.delayedShipments ?? 0} subtext="Require attention" icon={Package} surface="light" />
      </div>

      <SectionCard title="East African freight corridors" subtitle={`${data?.activeMapPoints?.length ?? 0} active shipment locations plotted`}>
        <CorridorMap points={data?.activeMapPoints || []} height={540} mobileHeight={360} gestureHandling="greedy" />
      </SectionCard>
    </div>
  );
}
