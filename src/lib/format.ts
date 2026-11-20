export const UGANDA_TIMEZONE = 'Africa/Kampala';

export function formatMoney(amount: number | null | undefined, currency = 'UGX'): string {
  const num = Number(amount || 0);
  const maxFrac = currency === 'UGX' ? 0 : 2;
  return `${currency} ${num.toLocaleString('en-UG', {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac,
  })}`;
}

export function formatDateEAT(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: UGANDA_TIMEZONE,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(d);
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const year = parts.find((p) => p.type === 'year')?.value || '2026';
  return `${day}/${month}/${year}`;
}

export function formatDateTimeEAT(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const datePart = formatDateEAT(d);
  const timePart = new Intl.DateTimeFormat('en-GB', {
    timeZone: UGANDA_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d);
  return `${datePart} ${timePart} EAT`;
}

export function formatWeight(weightKg: number | null | undefined, unit = 'kg'): string {
  if (weightKg == null || Number.isNaN(Number(weightKg))) return '—';
  const kg = Number(weightKg);
  if (unit === 'tonnes' || kg >= 1000) {
    const tonnes = kg / 1000;
    return `${tonnes.toLocaleString('en-UG', { maximumFractionDigits: 2 })} tonnes`;
  }
  return `${kg.toLocaleString('en-UG', { maximumFractionDigits: 1 })} kg`;
}

export const SHIPMENT_STATUS_ORDER = [
  'BOOKING_RECEIVED',
  'CARGO_COLLECTED',
  'WAREHOUSE_RECEIVED',
  'DOCUMENTATION_PROCESSING',
  'CUSTOMS_PROCESSING',
  'DISPATCHED',
  'IN_TRANSIT',
  'DESTINATION_ARRIVAL',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export const ALL_SHIPMENT_STATUSES = [
  ...SHIPMENT_STATUS_ORDER,
  'DELAYED',
  'EXCEPTION_REPORTED',
] as const;

export const SHIPMENT_STATUS_META: Record<
  string,
  { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }
> = {
  BOOKING_RECEIVED: { label: 'Booking Received', tone: 'neutral' },
  CARGO_COLLECTED: { label: 'Cargo Collected', tone: 'info' },
  WAREHOUSE_RECEIVED: { label: 'Warehouse Received', tone: 'info' },
  DOCUMENTATION_PROCESSING: { label: 'Documentation Processing', tone: 'info' },
  CUSTOMS_PROCESSING: { label: 'Customs Processing', tone: 'warning' },
  DISPATCHED: { label: 'Dispatched', tone: 'info' },
  IN_TRANSIT: { label: 'In Transit', tone: 'info' },
  DESTINATION_ARRIVAL: { label: 'Destination Arrival', tone: 'info' },
  OUT_FOR_DELIVERY: { label: 'Out for Delivery', tone: 'warning' },
  DELIVERED: { label: 'Delivered', tone: 'success' },
  DELAYED: { label: 'Delayed', tone: 'warning' },
  EXCEPTION_REPORTED: { label: 'Exception Reported', tone: 'danger' },
};

export const CUSTOMS_STATUS_META: Record<string, { label: string; tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' }> = {
  NOT_REQUIRED: { label: 'Not Required (Domestic)', tone: 'neutral' },
  DOCUMENTS_PENDING: { label: 'Documents Pending', tone: 'warning' },
  ENTRY_PREPARED: { label: 'Entry Prepared', tone: 'info' },
  BORDER_PROCESSING: { label: 'Border Processing', tone: 'warning' },
  INSPECTION_HOLD: { label: 'Inspection Hold', tone: 'danger' },
  DUTIES_SETTLED: { label: 'Duties Settled', tone: 'info' },
  CLEARED: { label: 'Customs Cleared', tone: 'success' },
};

export const DOCUMENT_TYPE_LABELS: Record<string, string> = {
  COMMERCIAL_INVOICE: 'Commercial Invoice',
  PACKING_LIST: 'Packing List',
  CARGO_MANIFEST: 'Cargo Manifest',
  BILL_OF_LADING: 'Bill of Lading (B/L)',
  AIRWAY_BILL: 'Airway Bill (AWB)',
  CUSTOMS_ENTRY: 'Customs Clearance Document',
  POD: 'Proof of Delivery (POD)',
  OTHER: 'Other Cargo Document',
};

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Cash',
  BANK_TRANSFER: 'Bank Transfer / EFT',
  MTN_MOMO: 'MTN Mobile Money',
  AIRTEL_MONEY: 'Airtel Money',
  CHEQUE: 'Cheque',
};

export const EXPENSE_CATEGORY_LABELS: Record<string, string> = {
  FUEL: 'Fuel & Diesel',
  TRANSPORTER_PAYOUT: 'Transporter Payout',
  BORDER_CUSTOMS: 'Border & Customs Handling',
  DRIVER_ALLOWANCE: 'Driver Safari Allowance',
  MAINTENANCE: 'Fleet Maintenance & Tyres',
  WAREHOUSE: 'Warehouse & Handling',
  ADMIN: 'Operations & Admin',
  OTHER: 'Other Expense',
};

export const VEHICLE_TYPE_LABELS: Record<string, string> = {
  TRUCK: 'Rigid Cargo Truck',
  TRAILER: 'Semi-Trailer',
  CONTAINER: 'Container Carrier (20ft/40ft)',
  TANKER: 'Bulk Tanker',
  REFRIGERATED: 'Refrigerated Truck',
  FLATBED: 'Flatbed Trailer',
  BOX_BODY: 'Box Body Truck',
  PICKUP: 'Pickup / Light Utility',
  VAN: 'Cargo Van',
};

// Real geographic coordinates for Uganda & East African freight hubs
export const EAST_AFRICA_COORDS: Record<string, [number, number]> = {
  kampala: [0.3136, 32.5811],
  entebbe: [0.0512, 32.4637],
  jinja: [0.439, 33.2032],
  mbarara: [-0.6072, 30.6545],
  gulu: [2.7724, 32.2881],
  malaba: [0.6352, 34.1811],
  busia: [0.4608, 34.0922],
  katuna: [-1.4258, 30.0119],
  mutukula: [-0.9964, 31.4161],
  elegu: [3.5625, 32.0697],
  mombasa: [-4.0435, 39.6682],
  nairobi: [-1.2921, 36.8219],
  kigali: [-1.9441, 30.0619],
  juba: [4.8594, 31.5713],
  'dar es salaam': [-6.7924, 39.2083],
};

export function lookupCityCoords(city: string | null | undefined): [number, number] | null {
  if (!city) return null;
  const key = city.trim().toLowerCase();
  if (EAST_AFRICA_COORDS[key]) return EAST_AFRICA_COORDS[key];
  for (const [k, coords] of Object.entries(EAST_AFRICA_COORDS)) {
    if (key.includes(k)) return coords;
  }
  return null;
}

export function exportToCsv(filename: string, headers: string[], rows: Array<Array<string | number | null | undefined>>): void {
  const escapeCell = (val: string | number | null | undefined) => {
    const s = String(val ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
