import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type { Request } from 'express';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import { config, type UserRole } from '../config.ts';
import { db, newId } from '../db.ts';

export interface JwtPayload {
  sub: string;
  email: string;
  role: UserRole;
  tokenVersion: number;
  customerId?: string | null;
  transporterId?: string | null;
  driverId?: string | null;
  clearingAgentId?: string | null;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hashed: string): Promise<boolean> {
  return bcrypt.compare(plain, hashed);
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 10) return 'Password must be at least 10 characters long.';
  if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must include at least one lowercase letter.';
  if (!/[0-9]/.test(password)) return 'Password must include at least one number.';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must include at least one symbol (e.g. !@#$%^&*).';
  return null;
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] }) as JwtPayload;
}

export function verifyFileMagicBytes(filePath: string): { valid: boolean; detectedMime?: string } {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(12);
    fs.readSync(fd, buf, 0, 12, 0);
    fs.closeSync(fd);

    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { valid: true, detectedMime: 'image/jpeg' };
    }
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return { valid: true, detectedMime: 'image/png' };
    }
    if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
      return { valid: true, detectedMime: 'image/webp' };
    }
    if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
      return { valid: true, detectedMime: 'application/pdf' };
    }
    return { valid: false };
  } catch {
    return { valid: false };
  }
}

export function generateTrackingNumber(): string {
  const settings = db.prepare('SELECT trackingPrefix FROM company_settings WHERE id = ?').get('default') as
    | { trackingPrefix: string }
    | undefined;
  const prefix = (settings?.trackingPrefix || 'BCL').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6);
  const year = new Date().getFullYear().toString().slice(-2);
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const checkStmt = db.prepare('SELECT id FROM shipments WHERE trackingNumber = ?');

  for (let attempt = 0; attempt < 8; attempt++) {
    const bytes = crypto.randomBytes(6);
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }
    const candidate = `${prefix}-${year}-${code}`;
    if (!checkStmt.get(candidate)) return candidate;
  }

  return `${prefix}-${year}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export function generateCode(prefix: string): string {
  const year = new Date().getFullYear().toString().slice(-2);
  const num = crypto.randomInt(10000, 99999);
  return `${prefix}-${year}-${num}`;
}

export function generateNextInvoiceNumber(): string {
  const tx = db.transaction(() => {
    const row = db
      .prepare('SELECT invoicePrefix, nextInvoiceSeq FROM company_settings WHERE id = ?')
      .get('default') as { invoicePrefix: string; nextInvoiceSeq: number } | undefined;
    const prefix = row?.invoicePrefix || 'BCL-INV';
    const seq = row?.nextInvoiceSeq || 1001;
    db.prepare(`UPDATE company_settings SET nextInvoiceSeq = ?, updatedAt = datetime('now') WHERE id = 'default'`).run(
      seq + 1
    );
    const year = new Date().getFullYear();
    return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
  });
  return tx();
}

export function computeUgxAmount(amount: number, currency: string, exchangeRate?: number | null): {
  currency: string;
  exchangeRate: number;
  convertedAmountUgx: number;
  conversionDate: string;
} {
  const cur = (currency || 'UGX').toUpperCase();
  const rate = cur === 'UGX' ? 1 : Number(exchangeRate && exchangeRate > 0 ? exchangeRate : 1);
  const convertedAmountUgx = Math.round(Number(amount || 0) * rate);
  return {
    currency: cur,
    exchangeRate: rate,
    convertedAmountUgx,
    conversionDate: new Date().toISOString().slice(0, 10),
  };
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function logAudit(params: {
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown> | null;
}): void {
  try {
    db.prepare(`
      INSERT INTO audit_logs (id, userId, action, entity, entityId, ipAddress, metadata)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId(),
      params.userId ?? null,
      params.action,
      params.entity,
      params.entityId ?? null,
      params.ipAddress ?? null,
      params.metadata ? JSON.stringify(params.metadata) : null
    );
  } catch (err) {
    console.error('Failed to write audit log:', err);
  }
}

export function deriveOverallShipmentStatus(shipmentId: string): string | null {
  const legs = db
    .prepare('SELECT status, legSequence FROM shipment_legs WHERE shipmentId = ? ORDER BY legSequence ASC')
    .all(shipmentId) as Array<{ status: string; legSequence: number }>;

  if (legs.length === 0) return null;

  if (legs.some((l) => l.status === 'EXCEPTION')) return 'EXCEPTION_REPORTED';
  if (legs.some((l) => l.status === 'DELAYED')) return 'DELAYED';

  const allCompleted = legs.every((l) => l.status === 'COMPLETED');
  if (allCompleted) return 'DELIVERED';

  const customsHold = db
    .prepare(`SELECT id FROM customs_cases WHERE shipmentId = ? AND status IN ('DOCUMENTS_PENDING','DECLARATION_FILED','BORDER_PROCESSING','INSPECTION_HOLD','DUTIES_ASSESSED') LIMIT 1`)
    .get(shipmentId);
  if (customsHold && legs.some((l) => l.status === 'ARRIVED' || l.status === 'IN_TRANSIT')) {
    return 'CUSTOMS_PROCESSING';
  }

  const lastLeg = legs[legs.length - 1];
  if (lastLeg.status === 'IN_TRANSIT' || lastLeg.status === 'COLLECTED') {
    return legs.length > 1 ? 'OUT_FOR_DELIVERY' : 'IN_TRANSIT';
  }
  if (legs.some((l) => l.status === 'IN_TRANSIT')) return 'IN_TRANSIT';
  if (legs.some((l) => l.status === 'COLLECTED')) return 'CARGO_COLLECTED';
  if (legs.some((l) => l.status === 'ASSIGNED')) return 'AWAITING_COLLECTION';

  return 'BOOKING_RECEIVED';
}
