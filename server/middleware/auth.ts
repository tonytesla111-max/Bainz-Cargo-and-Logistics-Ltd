import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import type { UserRole } from '../config.ts';
import { db } from '../db.ts';
import { verifyToken } from '../utils/security.ts';

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string | null;
  customerId?: string | null;
  transporterId?: string | null;
  driverId?: string | null;
  clearingAgentId?: string | null;
  mustChangePassword?: boolean;
}

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
}

function extractToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const match = cookieHeader
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('bcl_token='));
    if (match) {
      return decodeURIComponent(match.slice('bcl_token='.length));
    }
  }
  return null;
}

export function authenticate(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractToken(req);
  if (!token) {
    res.status(401).json({ message: 'Authentication required' });
    return;
  }
  try {
    const decoded = verifyToken(token);
    let user = db
      .prepare(
        `SELECT id, name, email, role, phone, customerId, transporterId, driverId, clearingAgentId,
                isActive, tokenVersion, mustChangePassword
         FROM users WHERE id = ?`
      )
      .get(decoded.sub) as
      | (Omit<AuthenticatedUser, 'mustChangePassword'> & { isActive: number; tokenVersion: number; mustChangePassword: number })
      | undefined;

    // A verified session can retain an old local user ID after a database
    // restore/reconciliation. If that ID is missing OR now points to an
    // inactive stale row, recover only to an active canonical account with
    // the same verified JWT email. Never reactivate a deliberately disabled
    // account as part of session recovery.
    if ((!user || !user.isActive) && decoded.email) {
      const canonicalUser = db
        .prepare(
          `SELECT id, name, email, role, phone, customerId, transporterId, driverId, clearingAgentId,
                  isActive, tokenVersion, mustChangePassword
           FROM users
           WHERE lower(email) = lower(?) AND isActive = 1
           ORDER BY updatedAt DESC
           LIMIT 1`
        )
        .get(decoded.email) as typeof user;
      if (canonicalUser) user = canonicalUser;
    }

    if (!user || !user.isActive) {
      res.status(401).json({ message: 'Account is inactive or no longer exists' });
      return;
    }
    if (user.tokenVersion !== decoded.tokenVersion) {
      res.status(401).json({ message: 'Session has been invalidated. Please sign in again.' });
      return;
    }

    req.user = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      customerId: user.customerId,
      transporterId: user.transporterId,
      driverId: user.driverId,
      clearingAgentId: user.clearingAgentId,
      mustChangePassword: Boolean(user.mustChangePassword),
    };
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired authentication token' });
  }
}

export function authorize(...allowedRoles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: 'Authentication required' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({ message: 'Insufficient permissions for this operation' });
      return;
    }
    next();
  };
}

/**
 * Strict row-level tenant isolation across all 8 roles.
 */
export function canUserAccessShipment(user: AuthenticatedUser, shipmentId: string): boolean {
  if (['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'].includes(user.role)) {
    return true;
  }

  if (user.role === 'CUSTOMER') {
    if (!user.customerId) return false;
    const row = db
      .prepare('SELECT id FROM shipments WHERE id = ? AND customerId = ?')
      .get(shipmentId, user.customerId);
    return Boolean(row);
  }

  if (user.role === 'TRANSPORTER_ADMIN') {
    if (!user.transporterId) return false;
    const row = db
      .prepare(
        `SELECT 1 FROM shipment_legs WHERE shipmentId = ? AND transporterId = ?
         UNION
         SELECT 1 FROM transporter_assignments WHERE shipmentId = ? AND transporterId = ?
         LIMIT 1`
      )
      .get(shipmentId, user.transporterId, shipmentId, user.transporterId);
    return Boolean(row);
  }

  if (user.role === 'DRIVER') {
    if (!user.driverId) return false;
    const row = db
      .prepare(
        `SELECT 1 FROM shipment_legs WHERE shipmentId = ? AND driverId = ?
         UNION
         SELECT 1 FROM transporter_assignments WHERE shipmentId = ? AND driverId = ?
         LIMIT 1`
      )
      .get(shipmentId, user.driverId, shipmentId, user.driverId);
    return Boolean(row);
  }

  if (user.role === 'CLEARING_AGENT') {
    if (!user.clearingAgentId) return false;
    const row = db
      .prepare('SELECT 1 FROM customs_cases WHERE shipmentId = ? AND clearingAgentId = ? LIMIT 1')
      .get(shipmentId, user.clearingAgentId);
    return Boolean(row);
  }

  return false;
}

export function canUserAccessLeg(user: AuthenticatedUser, legId: string): boolean {
  if (['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'].includes(user.role)) return true;
  const leg = db
    .prepare('SELECT id, shipmentId, transporterId, driverId FROM shipment_legs WHERE id = ?')
    .get(legId) as { id: string; shipmentId: string; transporterId: string | null; driverId: string | null } | undefined;
  if (!leg) return false;
  if (user.role === 'TRANSPORTER_ADMIN') return Boolean(user.transporterId && leg.transporterId === user.transporterId);
  if (user.role === 'DRIVER') return Boolean(user.driverId && leg.driverId === user.driverId);
  return false;
}

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests. Please try again shortly.' },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many authentication attempts. Please try again in 15 minutes.' },
});

export const publicTrackLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  max: 90,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Tracking rate limit reached. Please wait a moment and try again.' },
});

export const uploadLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Upload rate limit reached. Please try again shortly.' },
});
