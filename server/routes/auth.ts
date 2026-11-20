import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { config } from '../config.ts';
import { db, newId } from '../db.ts';
import { authenticate, authLimiter, type AuthedRequest } from '../middleware/auth.ts';
import {
  getClientIp,
  hashPassword,
  logActivity,
  signToken,
  validatePasswordStrength,
  verifyPassword,
} from '../utils/security.ts';

const router = Router();

const setupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(128),
  phone: z.string().trim().max(30).optional().nullable(),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

function setAuthCookie(res: Response, token: string): void {
  res.cookie('bcl_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  });
}

// GET /api/auth/status — public check for first-time setup and company branding
router.get('/status', (_req: Request, res: Response) => {
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  const settings = db
    .prepare('SELECT companyName, logoUrl, defaultCurrency, timezone, dateFormat FROM company_settings WHERE id = ?')
    .get('default') as Record<string, unknown> | undefined;

  res.json({
    needsSetup: userCount.count === 0,
    branding: settings || {
      companyName: 'Bainz Cargo & Logistics Ltd',
      logoUrl: null,
      defaultCurrency: 'UGX',
      timezone: 'Africa/Kampala',
      dateFormat: 'DD/MM/YYYY',
    },
  });
});

// POST /api/auth/setup — one-time initial Super Admin creation (only when zero users exist)
router.post('/setup', authLimiter, async (req: Request, res: Response) => {
  const existing = db.prepare('SELECT COUNT(*) as count FROM users').get() as { count: number };
  if (existing.count > 0) {
    res.status(403).json({ message: 'Initial administrator setup has already been completed.' });
    return;
  }

  const parsed = setupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid setup details', errors: parsed.error.flatten() });
    return;
  }

  const pwErr = validatePasswordStrength(parsed.data.password);
  if (pwErr) {
    res.status(422).json({ message: pwErr });
    return;
  }

  const id = newId();
  const hashed = await hashPassword(parsed.data.password);
  db.prepare(`
    INSERT INTO users (id, name, email, password, role, phone, isActive, mustChangePassword, tokenVersion)
    VALUES (?, ?, ?, ?, 'SUPER_ADMIN', ?, 1, 0, 0)
  `).run(id, parsed.data.name, parsed.data.email, hashed, parsed.data.phone || null);

  const token = signToken({ userId: id, role: 'SUPER_ADMIN', tokenVersion: 0 });
  setAuthCookie(res, token);

  logActivity({
    userId: id,
    action: 'INITIAL_ADMIN_SETUP',
    entity: 'User',
    entityId: id,
    ipAddress: getClientIp(req),
    metadata: { email: parsed.data.email },
  });

  res.status(201).json({
    token,
    user: {
      id,
      name: parsed.data.name,
      email: parsed.data.email,
      role: 'SUPER_ADMIN',
      phone: parsed.data.phone || null,
      companyId: null,
      mustChangePassword: false,
    },
  });
});

// POST /api/auth/login — hardened with per-account lockout and audit log
router.post('/login', authLimiter, async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Valid email and password are required.' });
    return;
  }

  const user = db
    .prepare(
      `SELECT id, name, email, password, role, phone, isActive, mustChangePassword, tokenVersion,
              failedLoginAttempts, lockedUntil, companyId
       FROM users WHERE email = ?`
    )
    .get(parsed.data.email) as
    | {
        id: string;
        name: string;
        email: string;
        password: string;
        role: string;
        phone: string | null;
        isActive: number;
        mustChangePassword: number;
        tokenVersion: number;
        failedLoginAttempts: number;
        lockedUntil: string | null;
        companyId: string | null;
      }
    | undefined;

  if (!user || !user.isActive) {
    res.status(401).json({ message: 'Invalid email or password.' });
    return;
  }

  if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
    res.status(423).json({
      message: 'Account temporarily locked due to repeated failed sign-in attempts. Try again in 15 minutes.',
    });
    return;
  }

  const valid = await verifyPassword(parsed.data.password, user.password);
  if (!valid) {
    const nextAttempts = (user.failedLoginAttempts || 0) + 1;
    const lockedUntil = nextAttempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
    db.prepare('UPDATE users SET failedLoginAttempts = ?, lockedUntil = ? WHERE id = ?').run(
      nextAttempts,
      lockedUntil,
      user.id
    );
    logActivity({
      userId: user.id,
      action: 'LOGIN_FAILED',
      entity: 'Auth',
      entityId: user.id,
      ipAddress: getClientIp(req),
      metadata: { attempts: nextAttempts },
    });
    res.status(401).json({ message: 'Invalid email or password.' });
    return;
  }

  db.prepare('UPDATE users SET failedLoginAttempts = 0, lockedUntil = NULL WHERE id = ?').run(user.id);

  const token = signToken({
    userId: user.id,
    role: user.role as Parameters<typeof signToken>[0]['role'],
    tokenVersion: user.tokenVersion,
  });
  setAuthCookie(res, token);

  logActivity({
    userId: user.id,
    action: 'LOGIN_SUCCESS',
    entity: 'Auth',
    entityId: user.id,
    ipAddress: getClientIp(req),
  });

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      companyId: user.companyId,
      mustChangePassword: Boolean(user.mustChangePassword),
    },
  });
});

// POST /api/auth/logout
router.post('/logout', authenticate, (req: AuthedRequest, res: Response) => {
  res.clearCookie('bcl_token', { path: '/' });
  logActivity({
    userId: req.user?.id,
    action: 'LOGOUT',
    entity: 'Auth',
    entityId: req.user?.id,
    ipAddress: getClientIp(req),
  });
  res.json({ message: 'Signed out successfully' });
});

// GET /api/auth/me
router.get('/me', authenticate, (req: AuthedRequest, res: Response) => {
  const user = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.phone, u.isActive, u.mustChangePassword, u.companyId,
              c.name as companyName
       FROM users u
       LEFT JOIN companies c ON c.id = u.companyId
       WHERE u.id = ?`
    )
    .get(req.user!.id) as Record<string, unknown> | undefined;

  if (!user) {
    res.status(404).json({ message: 'User not found' });
    return;
  }
  res.json({ ...user, mustChangePassword: Boolean(user.mustChangePassword) });
});

// POST /api/auth/change-password — invalidates all prior sessions via tokenVersion++
router.post('/change-password', authenticate, async (req: AuthedRequest, res: Response) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Current and new password are required.' });
    return;
  }

  const pwErr = validatePasswordStrength(parsed.data.newPassword);
  if (pwErr) {
    res.status(422).json({ message: pwErr });
    return;
  }

  const record = db
    .prepare('SELECT password, tokenVersion, role FROM users WHERE id = ?')
    .get(req.user!.id) as { password: string; tokenVersion: number; role: string } | undefined;

  if (!record || !(await verifyPassword(parsed.data.currentPassword, record.password))) {
    res.status(401).json({ message: 'Current password is incorrect.' });
    return;
  }

  const hashed = await hashPassword(parsed.data.newPassword);
  const nextVersion = record.tokenVersion + 1;
  db.prepare(
    `UPDATE users SET password = ?, mustChangePassword = 0, tokenVersion = ?, updatedAt = datetime('now') WHERE id = ?`
  ).run(hashed, nextVersion, req.user!.id);

  const token = signToken({
    userId: req.user!.id,
    role: record.role as Parameters<typeof signToken>[0]['role'],
    tokenVersion: nextVersion,
  });
  setAuthCookie(res, token);

  logActivity({
    userId: req.user!.id,
    action: 'PASSWORD_CHANGED',
    entity: 'User',
    entityId: req.user!.id,
    ipAddress: getClientIp(req),
  });

  res.json({ message: 'Password updated successfully.', token });
});

export default router;
