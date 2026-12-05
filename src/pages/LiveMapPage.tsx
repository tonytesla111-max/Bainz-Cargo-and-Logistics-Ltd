import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, MapPinned, Navigation, Package, RefreshCw } from 'lucide-react';
import { CorridorMap, type MapShipmentPoint } from '../components/CorridorMap';
import { AlertBanner, Button, EmptyState, KpiMetric, SectionCard, StatusText, TabBar } from '../components/ui';
import { api, ApiError } from '../lib/api';
import { formatDateTime, SHIPMENT_STATUS_META } from '../lib/format';

interface MapDashboardData {
  summary: {
    totalShipments: number;
    activeShipments: number;
    deliveredShipments: number;
    delayedShipments: number;
  };
  activeMapPoints: MapShipmentPoint[];
}

type MapFilter = 'all' | 'gps' | 'milestone' | 'delayed';

export function LiveMapPage() {
  const navigate = useNavigate();
  const [data, setData] = useState<MapDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<MapFilter>('all');

  const loadMapData = (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    api.get<MapDashboardData>('/finance/analytics/dashboard')
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load live cargo map data.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadMapData(false);
    const refresh = window.setInterval(() => loadMapData(true), 15000);
    return () => window.clearInterval(refresh);
  }, []);

  const summary = data?.summary;
  const allPoints = data?.activeMapPoints || [];

  const counts = useMemo(
    () => ({
      all: allPoints.length,
      gps: allPoints.filter((p) => p.locationSource === 'GPS').length,
      milestone: allPoints.filter((p) => p.locationSource === 'MILESTONE').length,
      delayed: allPoints.filter((p) => p.status === 'DELAYED' || p.status === 'EXCEPTION_REPORTED').length,
    }),
    [allPoints]
  );

  const visiblePoints = useMemo(() => {
    if (filter === 'gps') return allPoints.filter((p) => p.locationSource === 'GPS');
    if (filter === 'milestone') return allPoints.filter((p) => p.locationSource === 'MILESTONE');
    if (filter === 'delayed') return allPoints.filter((p) => p.status === 'DELAYED' || p.status === 'EXCEPTION_REPORTED');
    return allPoints;
  }, [allPoints, filter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[#FF6B00] text-xs font-bold uppercase tracking-[0.12em]">
            <MapPinned size={14} /> Operations intelligence
          </div>
          <h1 className="mt-1 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0B1A2E]">Live Cargo Map</h1>
          <p className="mt-1 text-sm text-slate-500">
            Refreshes every 15 seconds. GPS pins require driver location-sharing consent; otherwise the map plots recorded checkpoints or freight corridors.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => loadMapData(false)} disabled={loading}>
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

      <TabBar
        activeId={filter}
        onChange={setFilter}
        tabs={[
          { id: 'all', label: 'All Corridors', icon: MapPinned, count: counts.all },
          { id: 'gps', label: 'Live GPS', icon: Navigation, count: counts.gps },
          { id: 'milestone', label: 'Checkpoints', icon: Package, count: counts.milestone },
          { id: 'delayed', label: 'Delayed / Alert', icon: Package, count: counts.delayed },
        ]}
      />

      <SectionCard
        title="East African freight corridors"
        subtitle={`${visiblePoints.length} active shipment corridor${visiblePoints.length === 1 ? '' : 's'} shown`}
      >
        <CorridorMap
          points={visiblePoints}
          height={520}
          mobileHeight={340}
          gestureHandling="greedy"
          onSelectPoint={(p) => navigate(`/shipments/${p.id}`)}
        />
      </SectionCard>

      <SectionCard title="Plotted Active Shipments" subtitle="Click any shipment to open tracking timeline and transport details" noPadding>
        {visiblePoints.length === 0 ? (
          <EmptyState
            icon={MapPinned}
            title="No shipments match this filter"
            description="Select All Corridors or register a new cargo booking to monitor live movements."
          />
        ) : (
          <div className="divide-y divide-slate-100">
            {visiblePoints.map((pt) => {
              const st = SHIPMENT_STATUS_META[pt.status] || { label: pt.status, tone: 'neutral' as const };
              return (
                <Link
                  key={pt.id}
                  to={`/shipments/${pt.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-[#F3F6FA]/70 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <span className="font-mono text-sm font-bold text-[#0B1A2E]">{pt.trackingNumber}</span>
                      <StatusText label={st.label} tone={st.tone} />
                      <span className="text-[11px] font-semibold text-slate-500">
                        {pt.locationSource === 'GPS' ? 'Live GPS' : pt.locationSource === 'MILESTONE' ? 'Checkpoint' : 'Corridor'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {pt.originCity} → {pt.destCity}
                      {pt.vehicleReg ? ` · Vehicle ${pt.vehicleReg}` : ''}
                      {pt.lastLocation ? ` · ${pt.lastLocation}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-500 shrink-0">
                    {pt.locationUpdatedAt && (
                      <span className="font-mono tabular-nums">{formatDateTime(pt.locationUpdatedAt)}</span>
                    )}
                    <ArrowRight size={14} className="text-[#FF6B00]" />
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </SectionCard>
    </div>
  );
}
