import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import { config, type UserRole } from '../config.ts';
import { db, newId } from '../db.ts';

export const BCRYPT_ROUNDS = 12;

export interface JwtPayload {
  userId: string;
  role: UserRole;
  tokenVersion: number;
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters long';
  if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter';
  if (!/[a-z]/.test(password)) return 'Password must include at least one lowercase letter';
  if (!/[0-9]/.test(password)) return 'Password must include at least one number';
  return null;
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn as jwt.SignOptions['expiresIn'],
  });
}

export function verifyToken(token: string): JwtPayload {
  return jwt.verify(token, config.jwtSecret) as JwtPayload;
}

/**
 * Verifies real file magic bytes to prevent spoofed Content-Type uploads.
 * Allows only JPEG, PNG, WebP, and PDF.
 */
export function verifyFileMagicBytes(filePath: string): { valid: boolean; detectedMime?: string } {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buf, 0, 12, 0);
    if (bytesRead < 4) return { valid: false };

    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { valid: true, detectedMime: 'image/jpeg' };
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return { valid: true, detectedMime: 'image/png' };
    }
    // WebP: RIFF....WEBP
    if (
      bytesRead >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    ) {
      return { valid: true, detectedMime: 'image/webp' };
    }
    // PDF: %PDF-
    if (buf.subarray(0, 5).toString('ascii') === '%PDF-') {
      return { valid: true, detectedMime: 'application/pdf' };
    }

    return { valid: false };
  } finally {
    fs.closeSync(fd);
  }
}

export function generateTrackingNumber(): string {
  const settings = db
    .prepare('SELECT trackingPrefix FROM company_settings WHERE id = ?')
    .get('default') as { trackingPrefix?: string } | undefined;
  const prefix = (settings?.trackingPrefix || 'BCL').replace(/[^A-Z0-9]/gi, '').toUpperCase() || 'BCL';
  const yr = String(new Date().getFullYear()).slice(-2);
  // Non-sequential alphanumeric code (excludes ambiguous 0/O/1/I)
  const alphabet = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const bytes = crypto.randomBytes(6);
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return `${prefix}-${yr}-${code}`;
}

export function generateShipmentNumber(): string {
  const yr = new Date().getFullYear();
  const countRow = db.prepare('SELECT COUNT(*) as count FROM shipments').get() as { count: number };
  const seq = String(countRow.count + 1).padStart(4, '0');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `BCL-SHP-${yr}-${seq}-${suffix}`;
}

export function generateNextInvoiceNumber(): string {
  const tx = db.transaction(() => {
    const row = db
      .prepare('SELECT invoicePrefix, nextInvoiceSeq FROM company_settings WHERE id = ?')
      .get('default') as { invoicePrefix: string; nextInvoiceSeq: number } | undefined;
    const prefix = row?.invoicePrefix || 'BCL-INV';
    const seq = row?.nextInvoiceSeq || 1001;
    db.prepare('UPDATE company_settings SET nextInvoiceSeq = ?, updatedAt = datetime(\'now\') WHERE id = ?').run(
      seq + 1,
      'default'
    );
    return `${prefix}-${new Date().getFullYear()}-${seq}`;
  });
  return tx();
}

export function generateCode(prefix: string): string {
  const yr = new Date().getFullYear();
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${yr}-${suffix}`;
}

export function logActivity(params: {
  userId?: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  ipAddress?: string | null;
  metadata?: Record<string, unknown>;
}): void {
  try {
    db.prepare(`
      INSERT INTO activity_logs (id, userId, action, entity, entityId, ipAddress, metadata)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      newId(),
      params.userId || null,
      params.action,
      params.entity,
      params.entityId || null,
      params.ipAddress || null,
      params.metadata ? JSON.stringify(params.metadata) : null
    );
  } catch {
    // Audit log write failure should never crash an already-committed request
  }
}

export function getClientIp(req: { ip?: string; headers?: Record<string, unknown> }): string {
  const fwd = req.headers?.['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) return fwd.split(',')[0].trim();
  return req.ip || 'unknown';
}
