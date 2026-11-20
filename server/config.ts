import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const isProduction = process.env.NODE_ENV === 'production';

// Fail-fast in production if JWT_SECRET is missing, weak, or a known placeholder.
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
  // Persist a locally generated development secret inside ./data/.dev_jwt_secret
  // so tokens survive dev server restarts without ever hardcoding a secret in code.
  const dataDir = path.resolve(process.cwd(), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const secretFile = path.join(dataDir, '.dev_jwt_secret');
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
  const dataDir = path.resolve(process.cwd(), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  const secretFile = path.join(dataDir, '.dev_gps_secret');
  if (fs.existsSync(secretFile)) {
    return fs.readFileSync(secretFile, 'utf8').trim();
  }
  const generated = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(secretFile, generated, { mode: 0o600 });
  return generated;
}

export const UPLOAD_ROOT = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads');
export const DOCS_UPLOAD_DIR = path.join(UPLOAD_ROOT, 'documents');
export const LOGOS_UPLOAD_DIR = path.join(UPLOAD_ROOT, 'logos');
export const SQLITE_DB_PATH = path.resolve(process.cwd(), process.env.SQLITE_DB_PATH || 'data/bainz.db');

fs.mkdirSync(path.dirname(SQLITE_DB_PATH), { recursive: true });
fs.mkdirSync(DOCS_UPLOAD_DIR, { recursive: true });
fs.mkdirSync(LOGOS_UPLOAD_DIR, { recursive: true });

export const config = {
  isProduction,
  port: Number(process.env.PORT || 3000),
  jwtSecret: resolveJwtSecret(),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  gpsWebhookSecret: resolveGpsSecret(),
  defaultCurrency: 'UGX',
  defaultCountry: 'Uganda',
  defaultTimezone: 'Africa/Kampala',
  defaultCallingCode: '+256',
};

export const SHIPMENT_STATUSES = [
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
  'DELAYED',
  'EXCEPTION_REPORTED',
] as const;

export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

export const CUSTOMS_STATUSES = [
  'NOT_REQUIRED',
  'DOCUMENTS_PENDING',
  'ENTRY_PREPARED',
  'BORDER_PROCESSING',
  'INSPECTION_HOLD',
  'DUTIES_SETTLED',
  'CLEARED',
] as const;

export const CARGO_SCOPES = ['DOMESTIC', 'CROSS_BORDER', 'INTERNATIONAL'] as const;

export const DOCUMENT_TYPES = [
  'COMMERCIAL_INVOICE',
  'PACKING_LIST',
  'CARGO_MANIFEST',
  'BILL_OF_LADING',
  'AIRWAY_BILL',
  'CUSTOMS_ENTRY',
  'POD',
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
  'FUEL',
  'TRANSPORTER_PAYOUT',
  'BORDER_CUSTOMS',
  'DRIVER_ALLOWANCE',
  'MAINTENANCE',
  'WAREHOUSE',
  'ADMIN',
  'OTHER',
] as const;

export const VEHICLE_TYPES = [
  'TRUCK',
  'TRAILER',
  'CONTAINER',
  'TANKER',
  'REFRIGERATED',
  'FLATBED',
  'BOX_BODY',
  'PICKUP',
  'VAN',
] as const;

export const USER_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'OPERATOR',
  'VIEWER',
  'TRANSPORTER',
] as const;

export type UserRole = (typeof USER_ROLES)[number];
