import { ArrowRight, BookOpen, CheckCircle2, ChevronLeft, ChevronRight, HelpCircle, PlayCircle, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { UserRole } from '../context/AuthContext';
import { Button, Modal } from './ui';

export interface TutorialStep {
  title: string;
  summary: string;
  bullets: string[];
  actionLabel?: string;
  actionRoute?: string;
  actionId?: string;
}

export type TutorialScope = 'INTERNAL' | 'CUSTOMER' | 'TRANSPORTER_ADMIN' | 'CLEARING_AGENT' | 'DRIVER';

export function getTutorialScopeForRole(role?: UserRole | null): TutorialScope {
  if (role === 'CUSTOMER') return 'CUSTOMER';
  if (role === 'TRANSPORTER_ADMIN') return 'TRANSPORTER_ADMIN';
  if (role === 'CLEARING_AGENT') return 'CLEARING_AGENT';
  if (role === 'DRIVER') return 'DRIVER';
  return 'INTERNAL';
}

const TUTORIAL_CONTENT: Record<
  TutorialScope,
  { heading: string; intro: string; steps: TutorialStep[] }
> = {
  INTERNAL: {
    heading: 'Bainz Operations HQ — Platform Walkthrough',
    intro: 'Understand how Bainz coordinates multimodal freight, verified transporters, customs clearance, and dual-ledger profitability.',
    steps: [
      {
        title: '1. Freight Forwarding Operating Model',
        summary:
          'Bainz Cargo & Logistics Ltd owns customer relationships, bookings, customs workflows, tracking, and billing — while contracting independent verified transporters and clearing agencies.',
        bullets: [
          'Manage Air, Sea, Road, and Multimodal shipments across East Africa and global corridors.',
          'Switch into Customer, Transporter, Clearing Agency, or Driver views anytime from the View Switcher.',
        ],
        actionLabel: 'Open Management Dashboard',
        actionRoute: '/',
      },
      {
        title: '2. Quotations & Multi-Leg Cargo Booking',
        summary:
          'Price customer quotation requests in UGX or USD (locked at booking exchange rate) and convert accepted quotes into multi-leg shipments with one click.',
        bullets: [
          'Every shipment automatically generates a unique public tracking number.',
          'Track Sea, Air, Road, and Last-Mile legs independently under one shipment dossier.',
        ],
        actionLabel: 'Go to Customers & Quotes',
        actionRoute: '/customers',
      },
      {
        title: '3. Transporter Compliance Gate & Competitive RFQs',
        summary:
          'Independent transporters must upload Business Registration, Tax Clearance, and Goods-in-Transit Insurance before Management verifies them for cargo.',
        bullets: [
          'Publish RFQs to verified transporters and compare competitive quotes side by side.',
          'Management records an explicit approval rationale before awarding a contract.',
        ],
        actionLabel: 'Go to Transporters & RFQs',
        actionRoute: '/procurement',
      },
      {
        title: '4. Customs Clearance & Expiry Monitoring',
        summary:
          'Coordinate with Clearing Agencies at Malaba OSBP, Entebbe Airport, Mombasa, and Dar es Salaam with shared document vaults and 30-day expiry alerts.',
        bullets: [
          'Track declarations, border processing, inspection holds, duties, and release orders.',
          'Monitor expiring permits, vehicle fitness certificates, and GIT insurance.',
        ],
        actionLabel: 'Go to Customs & Compliance',
        actionRoute: '/customs',
      },
      {
        title: '5. Dual-Ledger Profit & Digital POD',
        summary:
          'Separate Customer Accounts Receivable from Transporter Accounts Payable and Direct Clearing/Port Expenses to measure true shipment contribution.',
        bullets: [
          'Capture digital recipient signatures and delivery photos on final handover.',
          'Compare Accrued Gross Contribution vs Cash Received in UGX.',
        ],
        actionLabel: 'Go to Finance & Ledgers',
        actionRoute: '/finance',
      },
    ],
  },
  CUSTOMER: {
    heading: 'Customer Portal — Quick Start Guide',
    intro: 'Everything you need to request freight pricing, book shipments, track cargo in real time, and download documents.',
    steps: [
      {
        title: '1. Request a Freight Quote',
        summary:
          'Choose your transport mode (Road, Sea, Air, or Multimodal) and route, or select an East African corridor preset to request pricing from Bainz Operations.',
        bullets: [
          'Track quotation status live from Requested to Priced & Sent.',
          'Accept a priced quotation in one click to proceed to cargo movement.',
        ],
        actionLabel: 'Request Quote Now',
        actionId: 'customer:quote',
      },
      {
        title: '2. Book Cargo Directly',
        summary:
          'Already ready to ship? Submit a direct cargo booking and immediately receive your Bainz tracking number.',
        bullets: [
          'Specify cargo description, weight in kg/tonnes, and final delivery address.',
          'Share your public tracking number with consignees without requiring a login.',
        ],
        actionLabel: 'Book Cargo Now',
        actionId: 'customer:book',
      },
      {
        title: '3. Track Progress & Download Documents',
        summary:
          'Each shipment card shows a clear 4-stage progress tracker (Booked → In Transit → Customs → Delivered) and authorized shipping documents.',
        bullets: [
          'Click Track & Docs on any shipment to view journey legs and border milestones.',
          'Download Bills of Lading, Customs Releases, and signed Proof of Delivery.',
        ],
        actionLabel: 'View My Shipments',
        actionId: 'customer:shipments',
      },
      {
        title: '4. Invoices & Operations Support',
        summary:
          'Review issued invoices, Mobile Money/Bank payments, and remaining balances, or send a direct question linked to a shipment.',
        bullets: [
          'Every payment receipt is reconciled transparently in UGX or your billing currency.',
          'Use Contact Operations anytime if you need urgent customs or delivery help.',
        ],
        actionLabel: 'View Invoices',
        actionId: 'customer:invoices',
      },
    ],
  },
  TRANSPORTER_ADMIN: {
    heading: 'Transporter Partner Portal — Quick Start Guide',
    intro: 'Get verified, quote Bainz RFQs, dispatch your trucks and drivers, and submit supplier invoices cleanly.',
    steps: [
      {
        title: '1. Complete Compliance Verification',
        summary:
          'Bainz only awards cargo to verified partners. Upload your Business Registration, Tax Clearance, and Goods-in-Transit Insurance.',
        bullets: [
          'Check your Verification Status banner at the top of the portal.',
          'Keep vehicle insurance and COMESA cross-border permits up to date.',
        ],
        actionLabel: 'Upload Compliance Doc',
        actionId: 'transporter:doc',
      },
      {
        title: '2. Respond to Invited RFQs',
        summary:
          'Review route, cargo weight, vehicle requirements, and pickup dates on invited RFQs, then submit your competitive quote.',
        bullets: [
          'Quote in UGX or USD with estimated transit days.',
          'Management reviews bids on price, transit time, and reliability.',
        ],
        actionLabel: 'View Open RFQs',
        actionId: 'transporter:rfqs',
      },
      {
        title: '3. Dispatch Truck & Driver',
        summary:
          'Once your quote is approved and awarded, assign one of your registered trucks and drivers so the driver sees the trip in the Driver Portal.',
        bullets: [
          'Register vehicles and drivers once under My Fleet & Drivers.',
          'Drivers receive pickup instructions and capture digital delivery signatures.',
        ],
        actionLabel: 'View Awarded Trips',
        actionId: 'transporter:assignments',
      },
      {
        title: '4. Submit Supplier Invoices',
        summary:
          'Bill Bainz Finance directly against your awarded assignment and monitor approval and Mobile Money or Bank settlement status.',
        bullets: [
          'Select the awarded assignment to auto-fill the agreed contract amount.',
          'Track paid vs remaining balance in real time.',
        ],
        actionLabel: 'Submit Supplier Invoice',
        actionId: 'transporter:invoice',
      },
    ],
  },
  CLEARING_AGENT: {
    heading: 'Clearing Agency Portal — Quick Start Guide',
    intro: 'Manage assigned border and port customs cases, access shipper documents, record duties, and issue release updates.',
    steps: [
      {
        title: '1. Review Assigned Clearance Cases',
        summary:
          'See every shipment assigned to your agency across Malaba OSBP, Entebbe Airport, Mombasa Port, or Katuna without internal clutter.',
        bullets: [
          'Filter by Action Needed to focus immediately on pending declarations and holds.',
          'Customer commercial pricing stays confidential and redacted.',
        ],
        actionLabel: 'Focus Action Needed',
        actionId: 'agency:pending',
      },
      {
        title: '2. Access Cargo Documents & Upload Declarations',
        summary:
          'Open Cargo Docs & Upload on any case to download the Commercial Invoice, Packing List, or Bill of Lading and attach your Customs Declaration or Release Order.',
        bullets: [
          'Documents you upload are immediately visible to Bainz Operations and authorized customers.',
          'Track document count right on each case card.',
        ],
      },
      {
        title: '3. Advance Clearance Status in One Click',
        summary:
          'Use quick stage buttons to move cases from Documents Pending → Declaration Filed → Border Processing → Customs Cleared (or flag an Inspection Hold).',
        bullets: [
          'Every status change automatically logs a public tracking milestone for the customer.',
          'Record URA/KRA declaration reference numbers, duties/taxes, and agency fees cleanly.',
        ],
      },
    ],
  },
  DRIVER: {
    heading: 'Driver Mobile Portal — Quick Start Guide',
    intro: 'Simple step-by-step trip workflow designed for drivers on the road.',
    steps: [
      {
        title: '1. Open Your Assigned Trip',
        summary:
          'Tap any trip card to view pickup location, border post, consignee contact, and delivery instructions.',
        bullets: ['Only trips assigned to you by your transport company appear here.'],
      },
      {
        title: '2. Update Collection & Border Checkpoints',
        summary:
          'Tap Confirm Cargo Collected when loaded, Start Transit when departing, or Log Checkpoint / Delay for border crossings.',
        bullets: ['Enable Live GPS Sharing only during active transit with your consent.'],
      },
      {
        title: '3. Capture Cargo Photos & Digital POD',
        summary:
          'On arrival, upload delivery photos and have the recipient sign directly on screen to complete the trip.',
        bullets: ['GPS sharing turns off automatically as soon as delivery is confirmed.'],
      },
    ],
  },
};

export function TutorialButton({
  scope,
  onAction,
  variant = 'light',
  compact = false,
}: {
  scope: TutorialScope;
  onAction?: (actionId: string) => void;
  variant?: 'dark' | 'light';
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open tutorial guide"
        title="Tutorial"
        className={`inline-flex items-center gap-1.5 ${
          compact ? 'px-2.5 sm:px-3.5' : 'px-3.5'
        } py-1.5 min-h-[36px] rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
          variant === 'dark'
            ? 'bg-[#FF6B00] hover:bg-[#E65F00] text-[#0B1A2E]'
            : 'bg-white border border-black/10 text-[#0B1A2E] hover:bg-[#E6ECF4]'
        }`}
      >
        <HelpCircle size={14} className="shrink-0" />
        <span className={compact ? 'hidden sm:inline' : ''}>Tutorial</span>
      </button>
      <TutorialModal open={open} onClose={() => setOpen(false)} scope={scope} onAction={onAction} />
    </>
  );
}

export function TutorialBanner({
  scope,
  onAction,
}: {
  scope: TutorialScope;
  onAction?: (actionId: string) => void;
}) {
  const storageKey = `bcl_tutorial_banner_dismissed_${scope}`;
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === '1';
    } catch {
      return false;
    }
  });
  const [modalOpen, setModalOpen] = useState(false);

  if (dismissed) {
    return <TutorialModal open={modalOpen} onClose={() => setModalOpen(false)} scope={scope} onAction={onAction} />;
  }

  const content = TUTORIAL_CONTENT[scope];

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      // ignore
    }
  };

  return (
    <>
      <div className="bg-white border border-black/[0.06] rounded-3xl px-6 py-4 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-full bg-[#FF6B00] text-[#0B1A2E] flex items-center justify-center shrink-0">
            <BookOpen size={18} />
          </div>
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-[#0B1A2E]">{content.heading}</p>
            <p className="text-xs text-slate-600 mt-0.5">{content.intro}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button size="sm" onClick={() => setModalOpen(true)}>
            <PlayCircle size={14} /> Start Guide
          </Button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss quick guide"
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-[#0B1A2E] hover:bg-[#E6ECF4]"
          >
            <X size={15} />
          </button>
        </div>
      </div>
      <TutorialModal open={modalOpen} onClose={() => setModalOpen(false)} scope={scope} onAction={onAction} />
    </>
  );
}

export function TutorialModal({
  open,
  onClose,
  scope,
  onAction,
}: {
  open: boolean;
  onClose: () => void;
  scope: TutorialScope;
  onAction?: (actionId: string) => void;
}) {
  const navigate = useNavigate();
  const [stepIdx, setStepIdx] = useState(0);

  const content = TUTORIAL_CONTENT[scope];
  const safeIdx = Math.min(stepIdx, content.steps.length - 1);
  const current = content.steps[safeIdx];

  const runStepAction = () => {
    onClose();
    if (current.actionId && onAction) {
      onAction(current.actionId);
    } else if (current.actionRoute) {
      navigate(current.actionRoute);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={content.heading} subtitle={content.intro} wide>
      <div className="space-y-5">
        {/* Step Navigation Bar */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-100 pb-3">
          {content.steps.map((st, idx) => (
            <button
              key={st.title}
              type="button"
              onClick={() => setStepIdx(idx)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors ${
                idx === safeIdx
                  ? 'bg-[#0B1A2E] text-[#FF6B00]'
                  : idx < safeIdx
                    ? 'bg-[#FF6B00]/30 text-[#0B1A2E]'
                    : 'bg-[#E6ECF4] text-slate-700 hover:bg-[#DCE4F0]'
              }`}
            >
              Step {idx + 1}
            </button>
          ))}
        </div>

        {/* Active Step Content */}
        <div className="bg-[#F3F6FA] border border-black/[0.06] rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-base font-bold text-[#0B1A2E]">{current.title}</h4>
            <span className="font-mono text-xs text-slate-500 tabular-nums">
              {safeIdx + 1} / {content.steps.length}
            </span>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">{current.summary}</p>
          <ul className="space-y-2 pt-1">
            {current.bullets.map((b) => (
              <li key={b} className="flex items-start gap-2 text-xs text-slate-700">
                <CheckCircle2 size={14} className="text-emerald-700 shrink-0 mt-0.5" />
                <span>{b}</span>
              </li>
            ))}
          </ul>

          {(current.actionLabel && (current.actionId || current.actionRoute)) && (
            <div className="pt-2">
              <Button size="sm" variant="accent" onClick={runStepAction}>
                <span>{current.actionLabel}</span>
                <ArrowRight size={13} />
              </Button>
            </div>
          )}
        </div>

        {/* Footer Controls */}
        <div className="flex items-center justify-between gap-3 pt-1">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={safeIdx === 0}
            onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
          >
            <ChevronLeft size={14} /> Previous
          </Button>
          <div className="flex items-center gap-2">
            {safeIdx < content.steps.length - 1 ? (
              <Button type="button" size="sm" onClick={() => setStepIdx((i) => Math.min(content.steps.length - 1, i + 1))}>
                Next Step <ChevronRight size={14} />
              </Button>
            ) : (
              <Button type="button" size="sm" onClick={onClose}>
                <CheckCircle2 size={14} /> Done
              </Button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}
