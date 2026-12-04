import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

const isProduction = process.env.NODE_ENV === 'production';
const isVercel = Boolean(process.env.VERCEL);
const runtimeDataDir = isVercel ? path.join(os.tmpdir(), 'bainz') : path.resolve(process.cwd(), 'data');

const FORBIDDEN_SECRETS = new Set([
  'change_this_to_a_random_64_char_string',
  'change_this_in_production_please',
  'change_this_to_a_long_random_secret_string_minimum_32_chars',
  'secret',
  'jwt_secret',
]);

function resolveJwtSecret(): string {
  const configured = (process.env.JWT_SECRET || '').trim();
  if (configured && configured.length >= 32 && !FORBIDDEN_SECRETS.has(configured)) {
    return configured;
  }
  if (isProduction) {
    throw new Error(
      'SECURITY ERROR: JWT_SECRET must be set to a cryptographically random string of at least 32 characters in production.'
    );
  }
  fs.mkdirSync(runtimeDataDir, { recursive: true });
  const secretFile = path.join(runtimeDataDir, '.dev_jwt_secret');
  if (fs.existsSync(secretFile)) {
    const existing = fs.readFileSync(secretFile, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

function resolveGpsSecret(): string {
  const configured = (process.env.GPS_WEBHOOK_SECRET || '').trim();
  if (configured) return configured;
  fs.mkdirSync(runtimeDataDir, { recursive: true });
  const secretFile = path.join(runtimeDataDir, '.dev_gps_secret');
  if (fs.existsSync(secretFile)) {
    return fs.readFileSync(secretFile, 'utf8').trim();
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

export const UPLOAD_ROOT = process.env.UPLOAD_DIR
  ? path.resolve(process.cwd(), process.env.UPLOAD_DIR)
  : isVercel
    ? path.join(runtimeDataDir, 'uploads')
    : path.resolve(process.cwd(), 'uploads');
export const DOCS_UPLOAD_DIR = path.join(UPLOAD_ROOT, 'documents');
export const TRANSPORTER_DOCS_DIR = path.join(UPLOAD_ROOT, 'transporter-docs');
export const POD_UPLOAD_DIR = path.join(UPLOAD_ROOT, 'pod');
export const LOGOS_UPLOAD_DIR = path.join(UPLOAD_ROOT, 'logos');
export const SQLITE_DB_PATH = process.env.SQLITE_DB_PATH
  ? path.resolve(process.cwd(), process.env.SQLITE_DB_PATH)
  : path.join(runtimeDataDir, 'bainz.db');

fs.mkdirSync(path.dirname(SQLITE_DB_PATH), { recursive: true });
fs.mkdirSync(DOCS_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(TRANSPORTER_DOCS_DIR, { recursive: true });
fs.mkdirSync(POD_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(LOGOS_UPLOAD_DIR, { recursive: true });

export const config = {
  isProduction,
  port: Number(process.env.PORT || 3000),
  allowedOrigin: (process.env.ALLOWED_ORIGIN || process.env.APP_URL || '').trim(),
  allowDemoWorkspaces: false, // Public demo workspaces and account switching are disabled in every environment.
  jwtSecret: resolveJwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  gpsWebhookSecret: resolveGpsSecret(),
  defaultCurrency: 'UGX',
  defaultCountry: 'Uganda',
  defaultTimezone: 'Africa/Kampala',
  defaultCallingCode: '+256',
  // External provider presence flags (never pretend active if unconfigured)
  providers: {
    emailConfigured: Boolean(process.env.SMTP_HOST && process.env.SMTP_USER),
    smsConfigured: Boolean(process.env.SMS_API_KEY && process.env.SMS_SENDER_ID),
    whatsappConfigured: Boolean(process.env.WHATSAPP_API_TOKEN && process.env.WHATSAPP_PHONE_ID),
    supabaseUrlConfigured: Boolean((process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim()),
    supabaseAuthConfigured: Boolean(
      (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim() &&
        (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim()
    ),
    supabaseDatabaseConfigured: Boolean(
      (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim() &&
        (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
    ),
    supabaseStorageConfigured: Boolean(
      (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim() &&
        (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim()
    ),
  },
};

export const USER_ROLES = [
  'SUPER_ADMIN',
  'MANAGEMENT',
  'OPERATIONS',
  'FINANCE',
  'CLEARING_AGENT',
  'TRANSPORTER_ADMIN',
  'DRIVER',
  'CUSTOMER',
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const INTERNAL_ROLES: UserRole[] = ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'];

export const CURRENCIES = ['UGX', 'USD', 'EUR', 'KES', 'TZS', 'RWF', 'CNY', 'AED'] as const;

export const SHIPMENT_MODES = ['ROAD', 'SEA', 'AIR', 'MULTIMODAL'] as const;
export const LEG_MODES = ['ROAD', 'SEA', 'AIR', 'RAIL', 'LAST_MILE'] as const;
export const CARGO_SCOPES = ['DOMESTIC', 'CROSS_BORDER', 'INTERNATIONAL'] as const;

export const SHIPMENT_STATUSES = [
  'BOOKING_RECEIVED',
  'AWAITING_COLLECTION',
  'CARGO_COLLECTED',
  'WAREHOUSE_RECEIVED',
  'DOCUMENTATION_PROCESSING',
  'CUSTOMS_PROCESSING',
  'DISPATCHED',
  'IN_TRANSIT',
  'DESTINATION_ARRIVAL',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELAYED',
  'EXCEPTION_REPORTED',
  'CANCELLED',
] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const LEG_STATUSES = [
  'PLANNED',
  'ASSIGNED',
  'COLLECTED',
  'IN_TRANSIT',
  'ARRIVED',
  'COMPLETED',
  'DELAYED',
  'EXCEPTION',
] as const;

export const VERIFICATION_STATUSES = [
  'PENDING_VERIFICATION',
  'VERIFIED',
  'REJECTED',
  'SUSPENDED',
] as const;

export const CUSTOMS_STATUSES = [
  'NOT_REQUIRED',
  'DOCUMENTS_PENDING',
  'DECLARATION_FILED',
  'BORDER_PROCESSING',
  'INSPECTION_HOLD',
  'DUTIES_ASSESSED',
  'DUTIES_SETTLED',
  'CLEARED',
] as const;

export const DOCUMENT_TYPES = [
  'COMMERCIAL_INVOICE',
  'PACKING_LIST',
  'CARGO_MANIFEST',
  'BILL_OF_LADING',
  'AIRWAY_BILL',
  'DELIVERY_NOTE',
  'CERTIFICATE_OF_ORIGIN',
  'PERMIT_LICENCE',
  'CUSTOMS_DECLARATION',
  'CUSTOMS_RELEASE',
  'INSPECTION_REPORT',
  'POD',
  'CARGO_PHOTO',
  'OTHER',
] as const;

export const TRANSPORTER_DOC_TYPES = [
  'BUSINESS_REGISTRATION',
  'TAX_CLEARANCE',
  'GOODS_IN_TRANSIT_INSURANCE',
  'THIRD_PARTY_INSURANCE',
  'OPERATING_LICENCE',
  'COMESA_PERMIT',
  'OTHER',
] as const;

export const PAYMENT_METHODS = [
  'CASH',
  'BANK_TRANSFER',
  'MTN_MOMO',
  'AIRTEL_MONEY',
  'CHEQUE',
] as const;

export const EXPENSE_CATEGORIES = [
  'CLEARING_AGENT',
  'CUSTOMS_DUTIES',
  'HANDLING_STORAGE',
  'PORT_AIRPORT_CHARGES',
  'BORDER_FEES',
  'CARGO_INSURANCE',
  'DOCUMENTATION',
  'OTHER',
] as const;

export const VEHICLE_TYPES = [
  'TRUCK',
  'TRAILER',
  'CONTAINER_CARRIER',
  'TANKER',
  'REFRIGERATED',
  'FLATBED',
  'BOX_BODY',
  'PICKUP',
  'VAN',
] as const;

export const NOTIFICATION_EVENTS = [
  'BOOKING_CONFIRMATION',
  'QUOTATION_READY',
  'TRANSPORTER_RFQ_INVITE',
  'TRANSPORTER_ASSIGNMENT',
  'CARGO_COLLECTION',
  'SHIPMENT_DISPATCH',
  'BORDER_PROCESSING',
  'CUSTOMS_CLEARANCE',
  'SHIPMENT_DELAY',
  'DELIVERY_ARRIVAL',
  'SUCCESSFUL_DELIVERY',
  'INVOICE_CREATED',
  'PAYMENT_CONFIRMED',
  'DOCUMENT_EXPIRY_ALERT',
  'SUPPORT_TICKET',
] as const;
