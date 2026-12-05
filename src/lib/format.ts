export type StatusTone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';

export const SHIPMENT_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  BOOKING_RECEIVED: { label: 'Booking Received', tone: 'neutral' },
  AWAITING_COLLECTION: { label: 'Awaiting Collection', tone: 'info' },
  CARGO_COLLECTED: { label: 'Cargo Collected', tone: 'info' },
  DISPATCHED: { label: 'Dispatched', tone: 'info' },
  IN_TRANSIT: { label: 'In Transit', tone: 'info' },
  CUSTOMS_PROCESSING: { label: 'At Customs', tone: 'warning' },
  DESTINATION_ARRIVAL: { label: 'Arrived at Destination Hub', tone: 'info' },
  OUT_FOR_DELIVERY: { label: 'Out for Delivery', tone: 'info' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  DELAYED: { label: 'Delayed', tone: 'warning' },
  EXCEPTION_REPORTED: { label: 'Exception Reported', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'danger' },
};

export const PAYMENT_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  NO_INVOICE: { label: 'Not Invoiced', tone: 'neutral' },
  UNPAID: { label: 'Unpaid', tone: 'warning' },
  PARTIALLY_PAID: { label: 'Partially Paid', tone: 'info' },
  PAID: { label: 'Paid', tone: 'success' },
};

export const LEG_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  PLANNED: { label: 'Planned', tone: 'neutral' },
  ASSIGNED: { label: 'Assigned', tone: 'info' },
  COLLECTED: { label: 'Collected', tone: 'info' },
  IN_TRANSIT: { label: 'In Transit', tone: 'info' },
  ARRIVED: { label: 'Arrived', tone: 'info' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  DELAYED: { label: 'Delayed', tone: 'warning' },
  EXCEPTION: { label: 'Exception', tone: 'danger' },
};

export const CUSTOMS_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  NOT_REQUIRED: { label: 'Not Required', tone: 'neutral' },
  DOCUMENTS_PENDING: { label: 'Documents Pending', tone: 'warning' },
  DECLARATION_FILED: { label: 'Declaration Filed', tone: 'info' },
  BORDER_PROCESSING: { label: 'Border Processing', tone: 'warning' },
  INSPECTION_HOLD: { label: 'Inspection Hold', tone: 'danger' },
  DUTIES_ASSESSED: { label: 'Duties Assessed', tone: 'warning' },
  DUTIES_SETTLED: { label: 'Duties Settled', tone: 'info' },
  CLEARED: { label: 'Customs Cleared', tone: 'success' },
};

export const VERIFICATION_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  PENDING_VERIFICATION: { label: 'Pending Verification', tone: 'warning' },
  VERIFIED: { label: 'Verified Partner', tone: 'success' },
  SUSPENDED: { label: 'Suspended', tone: 'danger' },
  REJECTED: { label: 'Rejected', tone: 'danger' },
};

export const FINANCIAL_STATUS_META: Record<string, { label: string; tone: StatusTone }> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  REQUESTED: { label: 'Requested', tone: 'warning' },
  SENT: { label: 'Sent', tone: 'info' },
  ACCEPTED: { label: 'Accepted', tone: 'success' },
  CONVERTED: { label: 'Converted to Booking', tone: 'success' },
  ISSUED: { label: 'Issued', tone: 'info' },
  PENDING_APPROVAL: { label: 'Pending Approval', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'info' },
  ACCRUED: { label: 'Accrued (Unpaid)', tone: 'warning' },
  PARTIALLY_PAID: { label: 'Partially Paid', tone: 'warning' },
  PAID: { label: 'Paid', tone: 'success' },
  DISPUTED: { label: 'Disputed', tone: 'danger' },
  CANCELLED: { label: 'Cancelled', tone: 'danger' },
  OPEN: { label: 'Open', tone: 'info' },
  QUOTED: { label: 'Quotes Received', tone: 'warning' },
  AWARDED: { label: 'Approved & Awarded', tone: 'success' },
  ASSIGNED: { label: 'Assigned', tone: 'info' },
  IN_PROGRESS: { label: 'In Progress', tone: 'info' },
  COMPLETED: { label: 'Completed', tone: 'success' },
  RESOLVED: { label: 'Resolved', tone: 'success' },
  CLOSED: { label: 'Closed', tone: 'neutral' },
  RECORDED: { label: 'Recorded', tone: 'info' },
  RECONCILED: { label: 'Reconciled', tone: 'success' },
  SUBMITTED: { label: 'Submitted', tone: 'info' },
  REJECTED: { label: 'Not Selected', tone: 'neutral' },
};

export const SHIPMENT_MODES = ['ROAD', 'SEA', 'AIR', 'MULTIMODAL'] as const;
export const LEG_MODES = ['ROAD', 'SEA', 'AIR', 'RAIL', 'LAST_MILE'] as const;
export const CARGO_SCOPES = ['DOMESTIC', 'CROSS_BORDER', 'INTERNATIONAL'] as const;
export const CURRENCIES = ['UGX', 'USD', 'EUR', 'KES', 'TZS', 'RWF', 'CNY', 'AED'] as const;
export const VEHICLE_TYPES = ['TRUCK', 'TRAILER', 'CONTAINER_CARRIER', 'VAN', 'PICKUP', 'FLATBED', 'TANKER', 'REFRIGERATED', 'BOX_BODY'] as const;
export const PAYMENT_METHODS = ['BANK_TRANSFER', 'MTN_MOMO', 'AIRTEL_MONEY', 'CASH', 'CHEQUE'] as const;

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  COMMERCIAL_INVOICE: 'Commercial Invoice',
  PACKING_LIST: 'Packing List',
  CARGO_MANIFEST: 'Cargo Manifest',
  BILL_OF_LADING: 'Bill of Lading (B/L)',
  AIRWAY_BILL: 'Air Waybill (AWB)',
  CERTIFICATE_OF_ORIGIN: 'Certificate of Origin',
  PERMIT_LICENCE: 'Import / Export Permit',
  CUSTOMS_DECLARATION: 'Customs Declaration',
  CUSTOMS_RELEASE: 'Customs Release Order',
  INSPECTION_REPORT: 'Inspection Report',
  DELIVERY_NOTE: 'Delivery Note',
  POD: 'Proof of Delivery (POD)',
  CARGO_PHOTO: 'Cargo / Inspection Photo',
  OTHER: 'Supporting Document',
};

export const TRANSPORTER_DOC_LABELS: Record<string, string> = {
  BUSINESS_REGISTRATION: 'Business Registration Certificate',
  TAX_CLEARANCE: 'Tax Clearance / TIN Certificate',
  GOODS_IN_TRANSIT_INSURANCE: 'Goods-in-Transit Insurance',
  THIRD_PARTY_INSURANCE: 'Third-Party Motor Insurance',
  OPERATING_LICENCE: 'Cross-Border / Operating Licence',
  COMESA_PERMIT: 'COMESA Yellow Card / Permit',
  OTHER: 'Other Compliance Document',
};

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  CLEARING_AGENT: 'Clearing Agent Fee',
  CUSTOMS_DUTIES: 'Customs Duties & Taxes',
  HANDLING_STORAGE: 'Handling & Storage',
  PORT_AIRPORT_CHARGES: 'Port / Airport Charges',
  BORDER_FEES: 'Border / Transit Fees',
  CARGO_INSURANCE: 'Cargo Insurance',
  DOCUMENTATION: 'Documentation & Permits',
  OTHER: 'Other Direct Shipment Cost',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  BANK_TRANSFER: 'Bank Transfer / RTGS',
  MTN_MOMO: 'MTN MoMo',
  AIRTEL_MONEY: 'Airtel Money',
  CASH: 'Cash',
  CHEQUE: 'Cheque',
};

export const CORE_ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Administrator',
  MANAGEMENT: 'Management',
  OPERATIONS: 'Operations',
  FINANCE: 'Finance',
  CLEARING_AGENT: 'Clearing Agent',
  TRANSPORTER_ADMIN: 'Transport Company Admin',
  DRIVER: 'Driver',
  CUSTOMER: 'Customer',
};

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Administrator',
  MANAGEMENT: 'Management',
  OPERATIONS: 'Operations Officer',
  FINANCE: 'Finance Officer',
  CLEARING_AGENT: 'Operations (Customs)',
  TRANSPORTER_ADMIN: 'Transporter Partner',
  DRIVER: 'Driver',
  CUSTOMER: 'Customer',
};

export function formatMoney(amount: number | null | undefined, currency = 'UGX'): string {
  const n = Number(amount ?? 0);
  if (!Number.isFinite(n)) return `${currency} 0`;
  const digits = currency === 'UGX' || currency === 'TZS' || currency === 'RWF' ? 0 : 2;
  return `${currency} ${n.toLocaleString('en-UG', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function formatUgx(amount: number | null | undefined): string {
  return formatMoney(amount, 'UGX');
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Kampala',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Kampala',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

const CITY_COORDS: Record<string, [number, number]> = {
  kampala: [0.3136, 32.5811],
  entebbe: [0.0512, 32.4637],
  jinja: [0.4244, 33.2041],
  mbale: [1.0821, 34.175],
  malaba: [0.635, 34.273],
  busia: [0.4608, 34.0922],
  gulu: [2.7724, 32.2881],
  lira: [2.2499, 32.8998],
  mbarara: [-0.6072, 30.6545],
  kabale: [-1.2486, 29.9899],
  katuna: [-1.4258, 30.0085],
  mutukula: [-0.9964, 31.4158],
  nimule: [3.5977, 32.0589],
  elegu: [3.5625, 32.0672],
  mombasa: [-4.0435, 39.6682],
  nairobi: [-1.2921, 36.8219],
  eldoret: [0.5143, 35.2698],
  nakuru: [-0.3031, 36.08],
  kisumu: [-0.0917, 34.768],
  kigali: [-1.9441, 30.0619],
  juba: [4.8594, 31.5713],
  'dar es salaam': [-6.7924, 39.2083],
  arusha: [-3.3869, 36.683],
  mwanza: [-2.5164, 32.9175],
  goma: [-1.6741, 29.2285],
  dubai: [25.2048, 55.2708],
  guangzhou: [23.1291, 113.2644],
  shanghai: [31.2304, 121.4737],
  shenzhen: [22.5431, 114.0579],
  mumbai: [19.076, 72.8777],
  london: [51.5072, -0.1276],
};

const SORTED_CITY_KEYS = Object.keys(CITY_COORDS).sort((a, b) => b.length - a.length);

export function lookupCityCoords(city: string | null | undefined): [number, number] | null {
  if (!city) return null;
  const normalized = city
    .trim()
    .toLowerCase()
    .replace(/[.,/\\-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return null;
  if (CITY_COORDS[normalized]) return CITY_COORDS[normalized];
  for (const k of SORTED_CITY_KEYS) {
    const escaped = k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|\\s)${escaped}(\\s|$)`).test(normalized)) {
      return CITY_COORDS[k];
    }
  }
  for (const k of SORTED_CITY_KEYS) {
    if (normalized.includes(k)) return CITY_COORDS[k];
  }
  return null;
}

export function downloadCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const escapeCell = (v: string | number | null | undefined) => {
    let s = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) {
      s = `'${s}`;
    }
    if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
