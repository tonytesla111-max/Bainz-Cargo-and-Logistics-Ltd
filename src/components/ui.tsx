import { AlertCircle, ArrowRight, CheckCircle2, Clock, Compass, Info, Search, X, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, FormEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { BrandMark } from './BrandMark';

export function getTimeGreeting(): string {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good morning';
  if (hr < 17) return 'Good afternoon';
  return 'Good evening';
}

const INVALID_GREETING_NAMES = new Set([
  'public',
  'public user',
  'public demo',
  'public demo workspace',
  'demo',
  'anonymous',
  'user',
  'guest',
  'unknown',
]);

export function getGreetingName(rawName?: string | null, fallback = 'Operations Team'): string {
  const cleaned = (rawName || '').trim();
  if (!cleaned) return fallback;
  const lower = cleaned.toLowerCase();
  if (INVALID_GREETING_NAMES.has(lower)) return fallback;
  if (lower === 'operations team') return 'Operations Team';
  const first = cleaned.split(/\s+/)[0] || '';
  if (!first || INVALID_GREETING_NAMES.has(first.toLowerCase())) return fallback;
  return first;
}

export function TabBar<T extends string>({
  tabs,
  activeId,
  onChange,
}: {
  tabs: ReadonlyArray<{ id: T; label: string; icon?: LucideIcon; count?: number }>;
  activeId: T;
  onChange: (id: T) => void;
}) {
  return (
    <div
      className="inline-flex max-w-full items-center gap-1 overflow-x-auto p-1 rounded-full bg-[#E6ECF4] no-print"
      role="tablist"
    >
      {tabs.map((tab) => {
        const active = tab.id === activeId;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(tab.id)}
            className={`min-h-[34px] pl-2 pr-3.5 py-1 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer inline-flex items-center gap-2 ${
              active
                ? 'bg-[#0B1A2E] text-white shadow-sm'
                : 'text-[#0B1A2E]/75 hover:text-[#0B1A2E] hover:bg-white/75'
            } ${!Icon ? 'pl-3.5' : ''}`}
          >
            {Icon && (
              <span
                className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                  active ? 'bg-[#FF6B00] text-[#0B1A2E]' : 'bg-white text-[#0B1A2E]'
                }`}
              >
                <Icon size={11} aria-hidden="true" />
              </span>
            )}
            <span>{tab.label}</span>
            {typeof tab.count === 'number' && (
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  active ? 'text-[#FF6B00]' : 'text-slate-500'
                }`}
              >
                {tab.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'accent' | 'soft' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}) {
  const variants = {
    primary: 'bg-[#0B1A2E] text-white hover:bg-[#142A47] border border-[#0B1A2E]',
    secondary: 'bg-white text-[#0B1A2E] hover:bg-[#E6ECF4] border border-black/10',
    accent: 'bg-[#FF6B00] text-[#0B1A2E] hover:bg-[#E65F00] border border-[#FF6B00] font-semibold',
    soft: 'bg-[#E6ECF4] text-[#0B1A2E] hover:bg-[#DCE4F0] border border-transparent',
    danger: 'bg-red-700 text-white hover:bg-red-800 border border-red-700',
    ghost: 'bg-transparent text-slate-600 hover:bg-[#E6ECF4] hover:text-[#0B1A2E] border border-transparent',
  };
  const sizes = {
    sm: 'px-3.5 py-1.5 text-xs min-h-[34px]',
    md: 'px-4.5 py-2 text-xs sm:text-sm min-h-[38px]',
  };
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 font-medium rounded-full transition-all active:scale-[0.98] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0B1A2E] focus-visible:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function SectionCard({
  title,
  subtitle,
  icon: Icon,
  action,
  children,
  className = '',
  noPadding = false,
}: {
  title?: string;
  subtitle?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  noPadding?: boolean;
}) {
  return (
    <section className={`bg-white border border-black/[0.05] rounded-[24px] overflow-hidden ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-3.5 sm:px-5 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            {Icon && (
              <span className="w-8 h-8 rounded-full bg-[#E6ECF4] text-[#0B1A2E] flex items-center justify-center shrink-0">
                <Icon size={15} aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              {title && <h2 className="font-display text-sm font-bold text-[#0B1A2E]">{title}</h2>}
              {subtitle && <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
          </div>
          {action && <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full sm:shrink-0">{action}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-4 sm:p-5'}>{children}</div>
    </section>
  );
}

/**
 * Semantic status text — strictly avoids candy pill enclosures.
 * Uses explicit color + icon + human-readable text label for color-blind accessibility.
 */
export function StatusText({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'info' | 'warning' | 'success' | 'danger';
}) {
  const styles = {
    neutral: 'text-slate-600',
    info: 'text-sky-700',
    warning: 'text-amber-700',
    success: 'text-emerald-700',
    danger: 'text-red-700',
  };
  const Icon =
    tone === 'success'
      ? CheckCircle2
      : tone === 'danger'
        ? AlertCircle
        : tone === 'warning'
          ? Clock
          : Info;

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${styles[tone]}`}>
      <Icon size={13} className="shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1A2E] tracking-tight">{title}</h1>
        {subtitle && <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

export function KpiMetric({
  label,
  value,
  subtext,
  icon: Icon,
  tone = 'default',
  surface = 'light',
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon?: LucideIcon;
  tone?: 'default' | 'success' | 'warning' | 'danger';
  surface?: 'light' | 'soft' | 'dark' | 'lime';
}) {
  const surfaceStyles = {
    light: 'bg-white border border-black/[0.05] text-[#0B1A2E]',
    soft: 'bg-[#E6ECF4] border border-transparent text-[#0B1A2E]',
    dark: 'bg-[#0B1A2E] border border-white/10 text-white',
    lime: 'bg-[#FF6B00] border border-transparent text-[#0B1A2E]',
  };
  const labelColor = surface === 'dark' ? 'text-slate-400' : 'text-slate-600';
  const subColor = surface === 'dark' ? 'text-slate-400' : 'text-slate-500';
  const iconWrap =
    surface === 'dark'
      ? 'bg-white/10 text-[#FF6B00]'
      : surface === 'soft'
        ? 'bg-white text-[#0B1A2E]'
        : surface === 'lime'
          ? 'bg-[#0B1A2E] text-[#FF6B00]'
          : 'bg-[#E6ECF4] text-[#0B1A2E]';

  const valueTone =
    surface === 'dark'
      ? {
          default: 'text-[#FF6B00]',
          success: 'text-[#FF6B00]',
          warning: 'text-[#FF6B00]',
          danger: 'text-rose-400',
        }[tone]
      : {
          default: 'text-[#0B1A2E]',
          success: 'text-emerald-700',
          warning: 'text-amber-700',
          danger: 'text-red-700',
        }[tone];

  return (
    <div className={`rounded-[24px] px-4 py-3.5 sm:px-5 sm:py-4 min-w-0 transition-colors ${surfaceStyles[surface]}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={`text-xs font-medium ${labelColor}`}>{label}</p>
          <p className={`mt-1 font-display text-lg min-[420px]:text-xl sm:text-2xl font-bold tabular-nums tracking-tight leading-tight break-words ${valueTone}`}>
            {value}
          </p>
          {subtext && <p className={`mt-0.5 text-[11px] ${subColor}`}>{subtext}</p>}
        </div>
        {Icon && (
          <span className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${iconWrap}`}>
            <Icon size={15} aria-hidden="true" />
          </span>
        )}
      </div>
    </div>
  );
}

export function ActionBannerCard({
  title,
  subtitle,
  to,
  onClick,
  variant = 'accent',
  icon: Icon,
}: {
  title: string;
  subtitle?: string;
  to?: string;
  onClick?: () => void;
  variant?: 'accent' | 'dark';
  icon?: LucideIcon;
}) {
  const palette =
    variant === 'dark'
      ? 'bg-[#0B1A2E] hover:bg-[#142A47] text-white'
      : 'bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E]';
  const subPalette = variant === 'dark' ? 'text-slate-300' : 'text-[#0B1A2E]/75';
  const arrowCircle =
    variant === 'dark' ? 'bg-[#FF6B00] text-[#0B1A2E]' : 'bg-[#0B1A2E] text-white';

  const content = (
    <div className="flex items-center justify-between gap-4 w-full">
      <div className="flex items-center gap-3 min-w-0">
        {Icon && (
          <span
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
              variant === 'dark' ? 'bg-white/10 text-[#FF6B00]' : 'bg-[#0B1A2E]/10 text-[#0B1A2E]'
            }`}
          >
            <Icon size={17} aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <p className="font-display text-base sm:text-lg font-bold tracking-tight leading-snug break-words">{title}</p>
          {subtitle && <p className={`text-xs leading-snug break-words mt-0.5 ${subPalette}`}>{subtitle}</p>}
        </div>
      </div>
      <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform group-hover:translate-x-0.5 ${arrowCircle}`}>
        <ArrowRight size={17} aria-hidden="true" />
      </span>
    </div>
  );

  const shell = `group block w-full text-left rounded-[26px] px-5 py-3.5 sm:px-6 sm:py-4 transition-all active:scale-[0.99] cursor-pointer ${palette}`;

  if (to) {
    return (
      <Link to={to} className={shell}>
        {content}
      </Link>
    );
  }

  return (
    <button type="button" onClick={onClick} className={shell}>
      {content}
    </button>
  );
}

export function FormField({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600 ml-0.5">*</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  wide = false,
  printable = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  wide?: boolean;
  printable?: boolean;
}) {
  if (!open) return null;
  return (
    <div
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#0B1A2E]/65 backdrop-blur-[3px] ${
        printable ? 'print:static print:inset-auto print:bg-white print:p-0 print:block' : 'no-print'
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`bg-white border border-black/[0.08] rounded-t-[28px] sm:rounded-3xl w-full ${
          wide ? 'sm:max-w-3xl' : 'sm:max-w-xl'
        } max-h-[90dvh] sm:max-h-[88dvh] flex flex-col shadow-2xl overflow-hidden ${
          printable ? 'print:max-h-none print:shadow-none print:border-0 print:rounded-none print:overflow-visible print:max-w-none' : ''
        }`}
        role="dialog"
        aria-modal="true"
      >
        <div
          className={`w-10 h-1 rounded-full bg-slate-300 mx-auto mt-2.5 sm:hidden shrink-0 ${printable ? 'no-print' : ''}`}
          aria-hidden="true"
        />
        <div className={`flex items-start justify-between gap-3 px-4 py-3.5 sm:px-6 sm:py-5 border-b border-slate-100 shrink-0 ${printable ? 'no-print' : ''}`}>
          <div className="min-w-0">
            <h3 className="font-display text-base sm:text-lg font-bold text-[#0B1A2E] break-words">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 mt-0.5 break-words">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-500 hover:text-[#0B1A2E] hover:bg-[#E6ECF4] transition-colors shrink-0"
          >
            <X size={17} />
          </button>
        </div>
        <div
          className={`p-4 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 flex-1 min-h-0 overflow-y-auto overscroll-contain ${
            printable ? 'print:overflow-visible print:p-0' : ''
          }`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

export function AlertBanner({
  type = 'error',
  message,
  onClose,
}: {
  type?: 'error' | 'success' | 'info' | 'warning';
  message?: string | null;
  onClose?: () => void;
}) {
  if (!message) return null;
  const styles = {
    error: 'bg-red-50 border-red-200 text-red-800',
    success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    info: 'bg-[#E6ECF4] border-black/10 text-[#0B1A2E]',
    warning: 'bg-amber-50 border-amber-200 text-amber-900',
  };
  return (
    <div className={`flex items-start justify-between gap-3 px-4 py-2.5 text-xs sm:text-sm border rounded-xl ${styles[type]}`}>
      <span>{message}</span>
      {onClose && (
        <button type="button" onClick={onClose} className="opacity-70 hover:opacity-100 shrink-0">
          <X size={15} />
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="py-10 px-6 text-center">
      {Icon && <Icon size={22} className="mx-auto mb-2 text-slate-400" />}
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-3.5 flex justify-center">{action}</div>}
    </div>
  );
}

export function SkeletonTable({ rows = 5, cols = 6 }: { rows?: number; cols?: number }) {
  return (
    <tbody>
      {Array.from({ length: rows }).map((_, r) => (
        <tr key={r} className="border-b border-slate-100">
          {Array.from({ length: cols }).map((__, c) => (
            <td key={c} className="px-4 py-2.5">
              <div className="h-3.5 bg-slate-100 rounded w-3/4" />
            </td>
          ))}
        </tr>
      ))}
    </tbody>
  );
}

export interface PortalNavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  disabled?: boolean;
}

export function PortalBottomDock({
  items,
  activeId,
  onSelect,
  primaryAction,
}: {
  items: ReadonlyArray<PortalNavItem>;
  activeId: string;
  onSelect: (id: string) => void;
  primaryAction?: { label: string; icon: LucideIcon; onClick: () => void };
}) {
  const PrimaryIcon = primaryAction?.icon;
  return (
    <div className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-xl text-[#0B1A2E] border-t border-black/[0.06] pb-[env(safe-area-inset-bottom)] no-print">
      <nav
        aria-label="Portal sections"
        className="max-w-lg mx-auto px-3 h-[68px] flex items-center justify-around gap-1.5"
      >
        {items.map(({ id, label, icon: Icon, disabled }) => {
          const active = activeId === id;
          return (
            <button
              key={id}
              type="button"
              disabled={disabled}
              onClick={() => onSelect(id)}
              aria-label={label}
              className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <span
                className={`w-10 h-10 rounded-full flex items-center justify-center transition-all ${
                  active
                    ? 'bg-[#FF6B00] text-[#0B1A2E] shadow-sm'
                    : 'bg-[#E6ECF4] text-[#0B1A2E] hover:bg-[#DCE4F0]'
                }`}
              >
                <Icon size={17} className="shrink-0" />
              </span>
              <span className={`text-[10px] leading-none font-semibold ${active ? 'text-[#0B1A2E]' : 'text-slate-500'}`}>
                {label}
              </span>
            </button>
          );
        })}

        {primaryAction && PrimaryIcon && (
          <button
            type="button"
            onClick={primaryAction.onClick}
            aria-label={primaryAction.label}
            className="flex flex-col items-center justify-center gap-0.5 min-h-[44px] cursor-pointer"
          >
            <span className="w-10 h-10 rounded-full bg-[#0B1A2E] hover:bg-[#142A47] text-[#FF6B00] shadow-sm flex items-center justify-center transition-transform active:scale-95">
              <PrimaryIcon size={17} className="shrink-0" />
            </span>
            <span className="text-[10px] leading-none font-semibold text-[#0B1A2E]">{primaryAction.label}</span>
          </button>
        )}
      </nav>
    </div>
  );
}

export function PortalShell({
  companyName,
  logoUrl,
  portalLabel,
  userName,
  items,
  activeId,
  onSelect,
  primaryAction,
  headerVariant = 'light',
  workspaceSwitcher,
  maxWidthClass = 'max-w-6xl',
  children,
}: {
  companyName: string;
  logoUrl?: string | null;
  portalLabel: string;
  userName?: string | null;
  items: ReadonlyArray<PortalNavItem>;
  activeId: string;
  onSelect: (id: string) => void;
  primaryAction?: { label: string; icon: LucideIcon; onClick: () => void };
  headerVariant?: 'light' | 'dark';
  workspaceSwitcher: ReactNode;
  maxWidthClass?: string;
  children: ReactNode;
}) {
  const PrimaryIcon = primaryAction?.icon;
  const activeItemLabel = items.find((i) => i.id === activeId)?.label || portalLabel;
  const initials =
    (userName || portalLabel)
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase() || 'BC';

  return (
    <div className="min-h-screen flex bg-[#F3F6FA] text-[#0B1A2E] overflow-x-clip">
      {/* Persistent Tablet & Desktop Portal Sidebar (768px+) */}
      <aside
        aria-label={`${portalLabel} navigation`}
        className="hidden md:flex md:flex-col md:w-56 lg:w-60 shrink-0 sticky top-0 h-screen bg-[#0B1A2E] text-white border-r border-white/10 no-print"
      >
        <div className="h-13 px-4 flex items-center gap-2.5 border-b border-white/10 shrink-0">
          <BrandMark logoUrl={logoUrl} companyName={companyName} size="sm" />
          <div className="min-w-0">
            <p className="font-display font-bold text-sm text-white truncate">{companyName}</p>
            <p className="text-[11px] text-[#FF6B00] font-medium truncate">{portalLabel}</p>
          </div>
        </div>

        {primaryAction && PrimaryIcon && (
          <div className="p-3 pb-1.5 shrink-0">
            <button
              type="button"
              onClick={primaryAction.onClick}
              className="w-full min-h-[42px] pl-4 pr-1.5 py-1.5 rounded-full bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E] text-xs font-bold inline-flex items-center justify-between gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <span className="truncate">{primaryAction.label}</span>
              <span className="w-7 h-7 rounded-full bg-[#0B1A2E] text-white flex items-center justify-center shrink-0">
                <PrimaryIcon size={14} />
              </span>
            </button>
          </div>
        )}

        <nav
          aria-label="Portal sections"
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-2 space-y-3"
        >
          <div className="space-y-1">
            {items.map(({ id, label, icon: Icon, disabled }) => {
              const active = activeId === id;
              return (
                <button
                  key={id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelect(id)}
                  className={`w-full min-h-[40px] flex items-center gap-2.5 pl-1.5 pr-3.5 rounded-full text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-[#FF6B00] text-[#0B1A2E] font-bold shadow-sm'
                      : 'text-slate-200 hover:bg-white/[0.08] hover:text-white font-medium'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                      active ? 'bg-[#0B1A2E] text-[#FF6B00]' : 'bg-white/[0.09] text-slate-200'
                    }`}
                  >
                    <Icon size={14} />
                  </span>
                  <span className="text-[13px] truncate">{label}</span>
                </button>
              );
            })}
          </div>

          <div className="pt-2.5 border-t border-white/10 space-y-1">
            <Link
              to="/track"
              className="min-h-[40px] flex items-center gap-2.5 pl-1.5 pr-3.5 rounded-full text-slate-200 hover:bg-white/[0.08] hover:text-white font-medium transition-colors"
            >
              <span className="w-7 h-7 rounded-full bg-white/[0.09] text-slate-200 flex items-center justify-center shrink-0">
                <Compass size={14} />
              </span>
              <span className="text-[13px] truncate">Track Shipment</span>
            </Link>
          </div>
        </nav>

        <div className="p-2.5 border-t border-white/10 shrink-0">
          <Link
            to="/profile"
            className="flex items-center gap-2.5 p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] transition-colors"
            title="View Account & Security"
          >
            <span className="w-8 h-8 rounded-full bg-white/12 text-[#FF6B00] font-display font-bold text-xs flex items-center justify-center shrink-0">
              {initials}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-white truncate">{userName || portalLabel}</p>
              <p className="text-[11px] text-slate-400 truncate">{portalLabel} · Profile</p>
            </div>
          </Link>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header
          className={`sticky top-0 z-30 border-b no-print ${
            headerVariant === 'dark'
              ? 'bg-[#0B1A2E] text-white border-white/10 md:bg-[#F3F6FA]/95 md:text-[#0B1A2E] md:border-black/[0.06] md:backdrop-blur-md'
              : 'bg-[#F3F6FA]/95 backdrop-blur-md border-black/[0.06]'
          }`}
        >
          <div className={`${maxWidthClass} mx-auto px-3 sm:px-6 h-12 flex items-center justify-between gap-2 sm:gap-3`}>
            <div className="flex items-center gap-2 min-w-0 md:hidden">
              <BrandMark logoUrl={logoUrl} companyName={companyName} size="sm" />
              <span className="font-display font-bold text-sm truncate">
                {companyName}
              </span>
            </div>

            <div className="hidden md:flex items-center gap-2 min-w-0">
              <span className="font-display font-semibold text-sm text-[#0B1A2E] truncate">
                {portalLabel} · {activeItemLabel}
              </span>
            </div>

            <div className="shrink-0">{workspaceSwitcher}</div>
          </div>
        </header>

        <main className={`${maxWidthClass} w-full mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-8 space-y-5 flex-1`}>
          {children}
        </main>
      </div>

      <PortalBottomDock
        items={items}
        activeId={activeId}
        onSelect={onSelect}
        primaryAction={primaryAction}
      />
    </div>
  );
}

export function SearchBar({
  value,
  onChange,
  onSubmit,
  placeholder = 'Search...',
  ariaLabel,
  size = 'md',
  mono = false,
  required = false,
  disabled = false,
  submitLabel,
  submitBusyLabel,
  submitVariant = 'dark',
  loading = false,
  className = '',
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit?: () => void;
  placeholder?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md' | 'lg';
  mono?: boolean;
  required?: boolean;
  disabled?: boolean;
  submitLabel?: string;
  submitBusyLabel?: string;
  submitVariant?: 'dark' | 'accent';
  loading?: boolean;
  className?: string;
}) {
  const sizes = {
    sm: {
      shell: `h-9 pl-1.5 ${submitLabel ? 'pr-1' : 'pr-3'} gap-2`,
      iconWrap: 'w-6 h-6',
      icon: 12,
      input: 'text-xs',
      btn: 'h-7 px-3 text-xs',
    },
    md: {
      shell: `h-10 pl-1.5 ${submitLabel ? 'pr-1' : 'pr-3.5'} gap-2`,
      iconWrap: 'w-7 h-7',
      icon: 13,
      input: 'text-xs sm:text-sm',
      btn: 'h-8 px-3.5 text-xs',
    },
    lg: {
      shell: `h-11 pl-2 ${submitLabel ? 'pr-1.5' : 'pr-4'} gap-2.5`,
      iconWrap: 'w-7 h-7',
      icon: 14,
      input: 'text-sm',
      btn: 'h-8 px-4 text-xs',
    },
  }[size];

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit?.();
  };

  const inner = (
    <>
      <span
        className={`${sizes.iconWrap} rounded-full bg-[#E6ECF4] text-[#0B1A2E] group-focus-within:bg-[#0B1A2E] group-focus-within:text-[#FF6B00] flex items-center justify-center shrink-0 transition-colors`}
        aria-hidden="true"
      >
        <Search size={sizes.icon} />
      </span>

      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        required={required}
        disabled={disabled}
        className={`flex-1 min-w-0 bg-transparent text-[#0B1A2E] placeholder:text-slate-400 focus:outline-none truncate ${sizes.input} ${
          mono
            ? 'font-mono uppercase tracking-[0.02em] placeholder:normal-case placeholder:font-sans placeholder:tracking-normal'
            : ''
        }`}
      />

      {value.length > 0 && !disabled && (
        <button
          type="button"
          onClick={() => onChange('')}
          aria-label="Clear search"
          className="w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-[#0B1A2E] hover:bg-black/[0.06] transition-colors shrink-0 cursor-pointer"
        >
          <X size={13} />
        </button>
      )}

      {submitLabel && (
        <button
          type="submit"
          disabled={disabled || loading}
          className={`inline-flex items-center justify-center gap-1.5 rounded-full transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${sizes.btn} ${
            submitVariant === 'accent'
              ? 'bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E] font-bold'
              : 'bg-[#0B1A2E] hover:bg-[#142A47] text-white font-semibold'
          }`}
        >
          <span>{loading && submitBusyLabel ? submitBusyLabel : submitLabel}</span>
          <ArrowRight size={12} className="shrink-0" />
        </button>
      )}
    </>
  );

  const shellClass = `group flex items-center rounded-full bg-white border border-black/[0.08] focus-within:border-[#0B1A2E] focus-within:ring-2 focus-within:ring-[#FF6B00]/30 transition-all duration-150 min-w-0 ${sizes.shell} ${className}`;

  if (onSubmit) {
    return (
      <form onSubmit={handleFormSubmit} role="search" className={shellClass}>
        {inner}
      </form>
    );
  }

  return (
    <div role="search" className={shellClass}>
      {inner}
    </div>
  );
}
