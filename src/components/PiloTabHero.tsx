import { ArrowRight, Star, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CorridorMap, type MapShipmentPoint } from './CorridorMap';

export interface PiloHeroAction {
  title: string;
  subtitle?: string;
  onClick?: () => void;
  to?: string;
  disabled?: boolean;
}

export interface PiloHeroCta {
  label: string;
  onClick?: () => void;
  to?: string;
}

export interface PiloHeroTab {
  id: string;
  label: string;
  icon: LucideIcon;
  badge?: string | number;
}

export interface PiloTabHeroProps {
  title: string;
  subtitle?: string;
  extraAction?: ReactNode;

  // Optional Dark Map Card (rendered ONLY when real map data is passed)
  mapPoints?: MapShipmentPoint[];
  focusOrigin?: string;
  focusDest?: string;
  mapTrail?: Array<{ lat: number; lng: number; label: string; time?: string }>;
  focusTitle?: string;
  focusSubtitle?: string;
  focusStatusLabel?: string;
  focusHighlights?: Array<{ label: string; value: string }>;
  focusFootnote?: string;
  focusCta?: PiloHeroCta;

  // Electric Lime Primary Banner + Paired Dual Metric Tiles
  primaryAction?: PiloHeroAction;
  leftMetric: {
    value: string | number;
    label: string;
    subtext?: string;
  };
  rightMetric: {
    value: string | number;
    label: string;
    subtext?: string;
    progressPct?: number;
  };

  // Optional Pilo circular icon sub-tabs
  tabs?: PiloHeroTab[];
  activeTab?: string;
  onTabChange?: (tabId: string) => void;
}

export function PiloTabHero({
  title,
  subtitle,
  extraAction,
  mapPoints,
  focusOrigin,
  focusDest,
  mapTrail,
  focusCta,
  primaryAction,
  leftMetric,
  rightMetric,
  tabs,
  activeTab,
  onTabChange,
}: PiloTabHeroProps) {
  const hasMap = Boolean(mapPoints || (focusOrigin && focusDest));
  const clampedPct =
    rightMetric.progressPct != null
      ? Math.max(0, Math.min(100, Math.round(rightMetric.progressPct)))
      : null;

  const renderFocusCta = () => {
    if (!focusCta) return null;
    const cls =
      'inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#0B1A2E] text-xs font-semibold shadow-md hover:bg-[#FF6B00] transition-colors whitespace-nowrap shrink-0';
    if (focusCta.to) {
      return (
        <Link to={focusCta.to} className={cls}>
          <span>{focusCta.label}</span>
          <ArrowRight size={13} />
        </Link>
      );
    }
    return (
      <button type="button" onClick={focusCta.onClick} className={cls}>
        <span>{focusCta.label}</span>
        <ArrowRight size={13} />
      </button>
    );
  };

  const renderPrimaryBanner = () => {
    if (!primaryAction) return null;
    const inner = (
      <>
        <div className="min-w-0">
          <p className="font-display text-base sm:text-lg font-bold tracking-tight text-[#0B1A2E] truncate">
            {primaryAction.title}
          </p>
          {primaryAction.subtitle && (
            <p className="text-xs font-medium text-[#0B1A2E]/75 mt-0.5 truncate">
              {primaryAction.subtitle}
            </p>
          )}
        </div>
        <span className="w-10 h-10 rounded-full bg-[#0B1A2E] text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
          <ArrowRight size={16} />
        </span>
      </>
    );

    const baseCls =
      'group w-full text-left rounded-[22px] bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E] px-5 py-4 flex items-center justify-between gap-3 transition-colors disabled:opacity-50';

    if (primaryAction.to) {
      return (
        <Link to={primaryAction.to} className={baseCls}>
          {inner}
        </Link>
      );
    }
    if (primaryAction.onClick) {
      return (
        <button type="button" onClick={primaryAction.onClick} disabled={primaryAction.disabled} className={baseCls}>
          {inner}
        </button>
      );
    }
    return <div className={baseCls}>{inner}</div>;
  };

  const metricPair = (
    <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5 sm:gap-3 flex-1">
      <div className="rounded-[22px] bg-[#E9EFF7] text-[#0B1A2E] p-3.5 sm:p-4 flex flex-col justify-between min-w-0">
        <p className="font-display text-xl sm:text-2xl font-bold tabular-nums tracking-tight leading-tight break-words">
          {leftMetric.value}
        </p>
        <div className="mt-2">
          <p className="text-xs font-semibold text-[#0B1A2E] truncate">{leftMetric.label}</p>
          {leftMetric.subtext && (
            <p className="text-[11px] text-slate-500 mt-0.5 truncate">{leftMetric.subtext}</p>
          )}
        </div>
      </div>

      <div className="rounded-[22px] bg-[#0B1A2E] text-white p-3.5 sm:p-4 flex flex-col justify-between min-w-0">
        <div>
          <p className="font-display text-lg sm:text-xl font-bold text-[#FF6B00] tabular-nums tracking-tight leading-tight flex items-center gap-1.5 break-words">
            <Star size={14} className="fill-[#FF6B00] text-[#FF6B00] shrink-0" aria-hidden="true" />
            <span className="truncate">{rightMetric.value}</span>
          </p>
          <p className="text-xs text-slate-400 mt-1 truncate">{rightMetric.label}</p>
        </div>

        {(clampedPct != null || rightMetric.subtext) && (
          <div className="mt-2.5 space-y-1">
            {clampedPct != null && (
              <div className="h-1 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#FF6B00] transition-[width] duration-300"
                  style={{ width: `${clampedPct}%` }}
                />
              </div>
            )}
            {rightMetric.subtext && (
              <p className="text-[11px] text-slate-400 truncate font-mono">{rightMetric.subtext}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-5 sm:space-y-6 no-print">
      {/* Pilo Generous Greeting Header */}
      <div className="flex flex-wrap items-end justify-between gap-3 pt-3 sm:pt-6 pb-1 sm:pb-2">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[2.25rem] sm:text-[2.95rem] lg:text-[3.35rem] font-medium text-[#0B1A2E] tracking-[-0.035em] leading-[1.06]">
            {title}
          </h1>
          {subtitle && (
            <p className="text-sm sm:text-[15px] font-semibold text-[#0B1A2E]/85 mt-3 sm:mt-3.5 tracking-[-0.01em]">
              {subtitle}
            </p>
          )}
        </div>

        {extraAction && <div className="flex items-center gap-2 shrink-0">{extraAction}</div>}
      </div>

      {/* Airy Layout: Full Map+Action Bento when map is active, or Streamlined Action+Metrics row on operational tabs */}
      {hasMap ? (
        <div className="grid lg:grid-cols-12 gap-3.5 sm:gap-4 items-stretch">
          <div className="lg:col-span-7 flex flex-col">
            <CorridorMap
              points={mapPoints || []}
              focusOrigin={focusOrigin}
              focusDest={focusDest}
              trail={mapTrail}
              height={340}
              mobileHeight={280}
              overlayAction={renderFocusCta()}
            />
          </div>
          <div className="lg:col-span-5 flex flex-col gap-3 justify-between">
            {renderPrimaryBanner()}
            {metricPair}
          </div>
        </div>
      ) : (
        <div className="grid lg:grid-cols-12 gap-3.5 items-stretch">
          {primaryAction ? (
            <>
              <div className="lg:col-span-5 flex flex-col justify-stretch">{renderPrimaryBanner()}</div>
              <div className="lg:col-span-7 flex">{metricPair}</div>
            </>
          ) : (
            <div className="lg:col-span-12 flex">{metricPair}</div>
          )}
        </div>
      )}

      {/* Pilo Circular Icon Tab Dock */}
      {tabs && tabs.length > 0 && onTabChange && (
        <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
          {tabs.map(({ id, label, icon: Icon, badge }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                className={`inline-flex items-center gap-2 pr-3.5 pl-1.5 py-1.5 min-h-[42px] rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0B1A2E] text-white'
                    : 'bg-white border border-black/[0.06] text-[#0B1A2E] hover:bg-[#E6ECF4]'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                    active ? 'bg-[#FF6B00] text-[#0B1A2E]' : 'bg-[#E9EFF7] text-[#0B1A2E]'
                  }`}
                >
                  <Icon size={14} />
                </span>
                <span>{label}</span>
                {badge !== undefined && (
                  <span className={`font-mono text-[11px] ${active ? 'text-[#FF6B00]' : 'text-slate-500'}`}>
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
