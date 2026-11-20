import type { NextFunction, Request, Response } from 'express';
import rateLimit from 'express-rate-limit';
import type { UserRole } from '../config.ts';
import { db } from '../db.ts';
import { verifyToken } from '../utils/security.ts';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: number;
  mustChangePassword: number;
  tokenVersion: number;
  companyId: string | null;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
}

export function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const match = cookieHeader
      .split(';')
      .map((p) => p.trim())
      .find((p) => p.startsWith('bcl_token='));
    if (match) return decodeURIComponent(match.slice('bcl_token='.length));
  }
  return null;
}

export function authenticate(req: AuthedRequest, res: Response, next: NextFunction): void {
  try {
    const token = extractToken(req);
    if (!token) {
      res.status(401).json({ message: 'Authentication required' });
      return;
    }

    const decoded = verifyToken(token);
    const user = db
      .prepare(
        'SELECT id, name, email, role, isActive, mustChangePassword, tokenVersion, companyId FROM users WHERE id = ?'
      )
      .get(decoded.userId) as AuthUser | undefined;

    if (!user || !user.isActive) {
      res.status(401).json({ message: 'Account inactive or not found' });
      return;
    }

    if (user.tokenVersion !== decoded.tokenVersion) {
      res.status(401).json({ message: 'Session invalidated. Please sign in again.' });
      return;
    }

    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired session token' });
  }
}

export function authorize(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ message: 'Authentication required' });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ message: 'Access denied: insufficient role permissions' });
      return;
    }
    next();
  };
}

/**
 * Row-level access guard for shipments:
 * - Internal Bainz roles (SUPER_ADMIN, ADMIN, MANAGER, OPERATOR, VIEWER) can view internal operations.
 * - TRANSPORTER users can only access shipments linked to their own transporter company (via awarded quote, vehicle, or shipper).
 */
export function canUserAccessShipment(user: AuthUser, shipmentId: string): boolean {
  if (user.role !== 'TRANSPORTER') return true;
  if (!user.companyId) return false;
  const row = db
    .prepare(`
      SELECT s.id
      FROM shipments s
      LEFT JOIN quotes q ON q.id = s.quoteId
      LEFT JOIN vehicles v ON v.id = s.vehicleId
      WHERE s.id = ?
        AND (s.shipperCompanyId = ? OR q.transporterId = ? OR v.companyId = ?)
    `)
    .get(shipmentId, user.companyId, user.companyId, user.companyId);
  return Boolean(row);
}

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 400,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many API requests, please try again shortly.' },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many failed sign-in attempts. Please wait 15 minutes.' },
});

export const publicTrackLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Tracking lookup limit reached. Please wait a few minutes.' },
});

export const uploadLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Upload limit reached, please try again later.' },
});
