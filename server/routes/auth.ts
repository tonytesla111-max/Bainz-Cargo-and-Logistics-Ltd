import { Router, type Request, type Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import {
  checkSupabaseBackendHealth,
  createSupabaseAuthUserIfConfigured,
  ensureSupabaseBuckets,
  getSupabasePublicConfig,
  mirrorRowToSupabase,
  syncAllSqliteToSupabase,
  updateSupabaseAuthUserIfConfigured,
  verifySupabaseJwt,
} from '../supabase.ts';
import { config, type UserRole } from '../config.ts';
import { db, newId } from '../db.ts';
import { authenticate, authLimiter, authorize, type AuthedRequest } from '../middleware/auth.ts';
import { dispatchNotification } from '../utils/notifications.ts';
import {
  getClientIp,
  hashPassword,
  logAudit,
  signToken,
  validatePasswordStrength,
  verifyPassword,
} from '../utils/security.ts';

const router = Router();

const setupSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(10).max(128),
  phone: z.string().trim().max(30).optional().nullable(),
});

const registerCustomerSchema = z.object({
  companyName: z.string().trim().min(2).max(160),
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().min(7).max(30),
  city: z.string().trim().max(100).optional().nullable(),
  country: z.string().trim().max(80).default('Uganda'),
  address: z.string().trim().max(240).optional().nullable(),
  password: z.string().min(10).max(128),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1).max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(10).max(128),
});

function setAuthCookie(res: Response, token: string): void {
  res.cookie('bcl_token', token, {
    httpOnly: true,
    sameSite: config.isProduction ? 'none' : 'lax',
    secure: config.isProduction,
    partitioned: config.isProduction,
    maxAge: 12 * 60 * 60 * 1000,
  });
}

function queryUserProfile(userId: string) {
  return db
    .prepare(
      `SELECT u.id, u.supabaseUserId, u.name, u.email, u.role, u.phone, u.avatarUrl, u.isActive, u.tokenVersion, u.mustChangePassword,
              u.customerId, u.transporterId, u.driverId, u.clearingAgentId,
              c.companyName as customerName,
              t.businessName as transporterName, t.verificationStatus as transporterVerificationStatus,
              ca.companyName as clearingAgentName,
              d.name as driverProfileName
       FROM users u
       LEFT JOIN customers c ON c.id = u.customerId
       LEFT JOIN transporters t ON t.id = u.transporterId
       LEFT JOIN clearing_agents ca ON ca.id = u.clearingAgentId
       LEFT JOIN drivers d ON d.id = u.driverId
       WHERE u.id = ?`
    )
    .get(userId) as
    | {
        id: string;
        supabaseUserId: string | null;
        name: string;
        email: string;
        role: UserRole;
        phone: string | null;
        avatarUrl: string | null;
        isActive: number;
        tokenVersion: number;
        mustChangePassword: number;
        customerId: string | null;
        transporterId: string | null;
        driverId: string | null;
        clearingAgentId: string | null;
        customerName: string | null;
        transporterName: string | null;
        transporterVerificationStatus: string | null;
        clearingAgentName: string | null;
        driverProfileName: string | null;
      }
    | undefined;
}

// GET /api/auth/status
router.get('/status', async (_req: Request, res: Response) => {
  const branding = db
    .prepare('SELECT companyName, logoUrl, defaultCurrency, timezone, dateFormat FROM company_settings WHERE id = ?')
    .get('default');
  // The first administrator is the control point for a real workspace.
  // Customer/partner registrations must not suppress administrator bootstrap.
  const activeAdminCount = (
    db.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'SUPER_ADMIN' AND isActive = 1 AND password NOT LIKE '!workspace-%'`).get() as { c: number }
  ).c;
  res.json({
    needsSetup: activeAdminCount === 0,
    allowDemoWorkspaces: config.allowDemoWorkspaces,
    branding,
    providers: config.providers,
    supabase: await getSupabasePublicConfig(),
  });
});

// GET /api/auth/supabase-status — Live check of Supabase Auth, PostgreSQL & Storage buckets
router.get('/supabase-status', async (_req: Request, res: Response) => {
  const status = await checkSupabaseBackendHealth();
  res.json(status);
});

// POST /api/auth/supabase-buckets/ensure — Verify/create all 4 private/public Storage buckets
router.post('/supabase-buckets/ensure', authenticate, authorize('SUPER_ADMIN'), async (_req: AuthedRequest, res: Response) => {
  const result = await ensureSupabaseBuckets();
  res.status(result.ok ? 200 : 503).json(result);
});

// POST /api/auth/supabase-sync — Full SQLite -> Supabase PostgreSQL reconciliation sync
router.post('/supabase-sync', authenticate, authorize('SUPER_ADMIN'), async (req: AuthedRequest, res: Response) => {
  const result = await syncAllSqliteToSupabase(db);
  logAudit({
    userId: req.user!.id,
    action: 'SUPABASE_DATABASE_SYNC',
    entity: 'System',
    ipAddress: getClientIp(req),
    metadata: { ok: result.ok, syncedTables: result.syncedTables, totalRows: result.totalRows },
  });
  res.status(result.ok ? 200 : 207).json(result);
});

// POST /api/auth/supabase-exchange — Verify Supabase Auth access JWT (Email / Google OAuth / Magic Link) & issue scoped Bainz session
router.post('/supabase-exchange', authLimiter, async (req: Request, res: Response) => {
  const supabasePub = await getSupabasePublicConfig();
  if (!supabasePub.configured && !supabasePub.backendConfigured) {
    res.status(503).json({
      message: 'Cloud authentication is not configured yet on this server.',
    });
    return;
  }

  const parsed = z
    .object({
      accessToken: z.string().trim().min(20),
      companyName: z.string().trim().min(2).max(160).optional(),
      phone: z.string().trim().min(7).max(30).optional(),
      city: z.string().trim().max(100).optional(),
      country: z.string().trim().max(80).optional(),
    })
    .safeParse(req.body || {});

  if (!parsed.success) {
    res.status(401).json({ message: 'Valid cloud access token is required.' });
    return;
  }

  let sbUser;
  try {
    sbUser = await verifySupabaseJwt(parsed.data.accessToken);
  } catch {
    res.status(401).json({ message: 'Invalid or expired cloud session token.' });
    return;
  }

  // Look up existing user by verified Supabase UUID or verified email
  const existing = db
    .prepare('SELECT id, supabaseUserId FROM users WHERE supabaseUserId = ? OR email = ?')
    .get(sbUser.id, sbUser.email) as { id: string; supabaseUserId: string | null } | undefined;

  let targetUserId = existing?.id;

  if (existing && (!existing.supabaseUserId || existing.supabaseUserId !== sbUser.id)) {
    db.prepare(`UPDATE users SET supabaseUserId = ?, avatarUrl = COALESCE(?, avatarUrl), updatedAt = datetime('now') WHERE id = ?`).run(
      sbUser.id,
      sbUser.avatarUrl || null,
      existing.id
    );
    void mirrorRowToSupabase(
      'users',
      db.prepare('SELECT * FROM users WHERE id = ?').get(existing.id) as Record<string, unknown>
    );
  }

  if (!targetUserId) {
    const adminEmails = new Set(
      (process.env.SUPABASE_ADMIN_EMAILS || '')
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean)
    );
    const hasRealUsers =
      (db.prepare(`SELECT COUNT(*) as c FROM users WHERE password NOT LIKE '!workspace-%'`).get() as { c: number }).c > 0;
    const assignAdmin = adminEmails.has(sbUser.email) || !hasRealUsers;

    targetUserId = newId();
    const internalHash = `!supabase-${sbUser.provider}-${crypto.randomBytes(12).toString('hex')}`;

    if (assignAdmin) {
      db.prepare(`
        INSERT INTO users (id, supabaseUserId, name, email, password, role, phone, avatarUrl, isActive, mustChangePassword, tokenVersion)
        VALUES (?, ?, ?, ?, ?, 'SUPER_ADMIN', ?, ?, 1, 0, 0)
      `).run(
        targetUserId,
        sbUser.id,
        sbUser.name,
        sbUser.email,
        internalHash,
        parsed.data.phone || sbUser.phone || null,
        sbUser.avatarUrl || null
      );
      void mirrorRowToSupabase(
        'users',
        db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as Record<string, unknown>
      );
    } else {
      const customerId = newId();
      const orgName = parsed.data.companyName || `${sbUser.name} Logistics`;
      const phone = parsed.data.phone || sbUser.phone || '+256';
      const tx = db.transaction(() => {
        db.prepare(`
          INSERT INTO customers (id, companyName, contactPerson, phone, email, city, country, billingCurrency)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'UGX')
        `).run(customerId, orgName, sbUser.name, phone, sbUser.email, parsed.data.city || null, parsed.data.country || 'Uganda');

        db.prepare(`
          INSERT INTO users (id, supabaseUserId, name, email, password, role, phone, avatarUrl, customerId, isActive, mustChangePassword, tokenVersion)
          VALUES (?, ?, ?, ?, ?, 'CUSTOMER', ?, ?, ?, 1, 0, 0)
        `).run(
          targetUserId,
          sbUser.id,
          sbUser.name,
          sbUser.email,
          internalHash,
          phone,
          sbUser.avatarUrl || null,
          customerId
        );
      });
      tx();
      void mirrorRowToSupabase(
        'customers',
        db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<string, unknown>
      );
      void mirrorRowToSupabase(
        'users',
        db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as Record<string, unknown>
      );
    }
  }

  const user = queryUserProfile(targetUserId);
  if (!user || !user.isActive) {
    res.status(403).json({ message: 'Your account is deactivated. Contact Bainz administration.' });
    return;
  }

  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: user.tokenVersion,
    customerId: user.customerId,
    transporterId: user.transporterId,
    driverId: user.driverId,
    clearingAgentId: user.clearingAgentId,
  });
  setAuthCookie(res, token);

  logAudit({
    userId: user.id,
    action: 'SUPABASE_LOGIN_SUCCESS',
    entity: 'User',
    entityId: user.id,
    ipAddress: getClientIp(req),
    metadata: { supabaseUserId: sbUser.id, provider: sbUser.provider, role: user.role },
  });

  res.json({
    token,
    supabaseUser: sbUser,
    user: {
      id: user.id,
      supabaseUserId: user.supabaseUserId,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      customerId: user.customerId,
      customerName: user.customerName,
      transporterId: user.transporterId,
      transporterName: user.transporterName,
      transporterVerificationStatus: user.transporterVerificationStatus,
      driverId: user.driverId,
      clearingAgentId: user.clearingAgentId,
      clearingAgentName: user.clearingAgentName,
      mustChangePassword: Boolean(user.mustChangePassword),
    },
  });
});

// Seamless internal Operations Team entry without any demo user naming
router.post('/public-session', authLimiter, (req: Request, res: Response) => {
  if (config.isProduction && process.env.ALLOW_PUBLIC_OPERATIONS_DESK !== 'true') {
    res.status(403).json({ message: 'Direct Operations Desk session is disabled in production. Sign in with your account.' });
    return;
  }
  db.prepare(`DELETE FROM users WHERE lower(email) LIKE '%public-demo%'`).run();

  const existing = db
    .prepare(`SELECT id, password FROM users WHERE lower(email) = 'operations@bainz.local'`)
    .get() as { id: string; password: string } | undefined;

  let opsId = existing?.id || 'bainz-ops-desk';
  if (existing) {
    const needsNewLock = existing.password.startsWith('!workspace-');
    if (needsNewLock) {
      const lockHash = `!internal-ops-${crypto.randomBytes(24).toString('hex')}`;
      db.prepare(
        `UPDATE users SET name = 'Operations Team', role = 'SUPER_ADMIN', password = ?, isActive = 1, mustChangePassword = 0, updatedAt = datetime('now') WHERE id = ?`
      ).run(lockHash, existing.id);
    } else {
      db.prepare(
        `UPDATE users SET name = 'Operations Team', role = 'SUPER_ADMIN', isActive = 1, mustChangePassword = 0, updatedAt = datetime('now') WHERE id = ?`
      ).run(existing.id);
    }
  } else {
    const lockHash = `!internal-ops-${crypto.randomBytes(24).toString('hex')}`;
    db.prepare(`
      INSERT INTO users (id, name, email, password, role, phone, isActive, mustChangePassword, tokenVersion)
      VALUES (?, 'Operations Team', 'operations@bainz.local', ?, 'SUPER_ADMIN', NULL, 1, 0, 0)
    `).run(opsId, lockHash);
  }

  const user = queryUserProfile(opsId);
  if (!user) {
    res.status(500).json({ message: 'Unable to initialize Operations Team session.' });
    return;
  }

  const fullUserRow = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as Record<string, unknown> | undefined;
  if (fullUserRow) {
    void mirrorRowToSupabase('users', fullUserRow);
  }

  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: user.tokenVersion,
    customerId: user.customerId,
    transporterId: user.transporterId,
    driverId: user.driverId,
    clearingAgentId: user.clearingAgentId,
  });
  setAuthCookie(res, token);

  logAudit({
    userId: user.id,
    action: 'OPERATIONS_SESSION_OPENED',
    entity: 'User',
    entityId: user.id,
    ipAddress: getClientIp(req),
    metadata: { role: user.role },
  });

  res.json({
    token,
    user: {
      id: user.id,
      supabaseUserId: user.supabaseUserId,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      customerId: user.customerId,
      customerName: user.customerName,
      transporterId: user.transporterId,
      transporterName: user.transporterName,
      transporterVerificationStatus: user.transporterVerificationStatus,
      driverId: user.driverId,
      clearingAgentId: user.clearingAgentId,
      clearingAgentName: user.clearingAgentName,
      mustChangePassword: Boolean(user.mustChangePassword),
    },
  });
});

// GET /api/auth/workspaces — Available role & partner workspaces for instant switching in preview/demo mode
router.get('/workspaces', (_req: Request, res: Response) => {
  if (!config.allowDemoWorkspaces) {
    res.status(403).json({ message: 'Workspace switching is disabled in production mode.' });
    return;
  }
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.role, u.customerId, u.transporterId, u.driverId, u.clearingAgentId,
              c.companyName as customerName,
              t.businessName as transporterName, t.verificationStatus as transporterVerificationStatus,
              ca.companyName as clearingAgentName,
              d.name as driverProfileName
       FROM users u
       LEFT JOIN customers c ON c.id = u.customerId
       LEFT JOIN transporters t ON t.id = u.transporterId
       LEFT JOIN clearing_agents ca ON ca.id = u.clearingAgentId
       LEFT JOIN drivers d ON d.id = u.driverId
       WHERE u.isActive = 1
       ORDER BY CASE u.role
         WHEN 'SUPER_ADMIN' THEN 0
         WHEN 'OPERATIONS' THEN 1
         WHEN 'MANAGEMENT' THEN 2
         WHEN 'FINANCE' THEN 3
         WHEN 'CUSTOMER' THEN 4
         WHEN 'TRANSPORTER_ADMIN' THEN 5
         WHEN 'CLEARING_AGENT' THEN 6
         WHEN 'DRIVER' THEN 7
         ELSE 8
       END, u.name ASC`
    )
    .all();

  res.json({ data: rows });
});

// POST /api/auth/switch-workspace — Issue a genuine scoped JWT & HttpOnly cookie for the chosen workspace
router.post('/switch-workspace', (req: Request, res: Response) => {
  if (!config.allowDemoWorkspaces) {
    res.status(403).json({ message: 'Workspace switching is disabled in production mode.' });
    return;
  }
  const parsed = z
    .object({
      userId: z.string().min(1).optional(),
      role: z.string().min(1).optional(),
    })
    .safeParse(req.body || {});

  if (!parsed.success) {
    res.status(400).json({ message: 'Workspace userId or role is required.' });
    return;
  }

  let targetId = parsed.data.userId;
  if (!targetId && parsed.data.role) {
    const byRole = db.prepare('SELECT id FROM users WHERE role = ? AND isActive = 1 ORDER BY createdAt ASC LIMIT 1').get(parsed.data.role) as
      | { id: string }
      | undefined;
    targetId = byRole?.id;
  }
  if (!targetId) {
    const fallback = db.prepare(`SELECT id FROM users WHERE isActive = 1 ORDER BY CASE WHEN role = 'SUPER_ADMIN' THEN 0 ELSE 1 END, createdAt ASC LIMIT 1`).get() as
      | { id: string }
      | undefined;
    targetId = fallback?.id;
  }

  const user = targetId ? queryUserProfile(targetId) : undefined;
  if (!user || !user.isActive) {
    res.status(404).json({ message: 'Selected workspace is unavailable or inactive.' });
    return;
  }

  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: user.tokenVersion,
    customerId: user.customerId,
    transporterId: user.transporterId,
    driverId: user.driverId,
    clearingAgentId: user.clearingAgentId,
  });
  setAuthCookie(res, token);

  logAudit({
    userId: user.id,
    action: 'WORKSPACE_SWITCHED',
    entity: 'User',
    entityId: user.id,
    ipAddress: getClientIp(req),
    metadata: { role: user.role },
  });

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      customerId: user.customerId,
      customerName: user.customerName,
      transporterId: user.transporterId,
      transporterName: user.transporterName,
      transporterVerificationStatus: user.transporterVerificationStatus,
      driverId: user.driverId,
      clearingAgentId: user.clearingAgentId,
      clearingAgentName: user.clearingAgentName,
      mustChangePassword: Boolean(user.mustChangePassword),
    },
  });
});

// POST /api/auth/quick-customer — Instant customer profile onboarding without sign-in friction (preview/demo only)
router.post('/quick-customer', authLimiter, (req: Request, res: Response) => {
  if (!config.allowDemoWorkspaces) {
    res.status(403).json({ message: 'Instant workspace creation is disabled in production mode.' });
    return;
  }
  const parsed = z
    .object({
      companyName: z.string().trim().min(2).max(160),
      name: z.string().trim().min(2).max(100),
      phone: z.string().trim().min(7).max(30),
      email: z.string().trim().email().toLowerCase().optional().or(z.literal('')),
      city: z.string().trim().max(100).optional().nullable(),
      country: z.string().trim().max(80).default('Uganda'),
      address: z.string().trim().max(240).optional().nullable(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Please provide company name, contact name, and phone number.' });
    return;
  }

  const d = parsed.data;
  const customerId = newId();
  const userId = newId();
  const email = d.email || `customer-${customerId.slice(0, 8)}@bainz-workspace.local`;
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
    res.status(409).json({ message: 'A workspace user with this email already exists.' });
    return;
  }
  const internalLock = `!workspace-${Date.now()}-${customerId}`;

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO customers (id, companyName, contactPerson, phone, email, address, city, country, billingCurrency)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'UGX')
    `).run(customerId, d.companyName, d.name, d.phone, d.email || null, d.address || null, d.city || null, d.country || 'Uganda');

    db.prepare(`
      INSERT INTO users (id, name, email, password, role, phone, customerId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, 'CUSTOMER', ?, ?, 1, 0, 0)
    `).run(userId, d.name, email, internalLock, d.phone, customerId);
  });
  tx();

  const token = signToken({
    sub: userId,
    email,
    role: 'CUSTOMER',
    tokenVersion: 0,
    customerId,
  });
  setAuthCookie(res, token);

  logAudit({ userId, action: 'QUICK_CUSTOMER_ONBOARD', entity: 'Customer', entityId: customerId, ipAddress: getClientIp(req), metadata: { companyName: d.companyName } });

  res.status(201).json({
    token,
    user: {
      id: userId,
      name: d.name,
      email,
      role: 'CUSTOMER',
      phone: d.phone,
      customerId,
      customerName: d.companyName,
    },
  });
});

// POST /api/auth/quick-transporter — Instant transporter partner onboarding without sign-in friction (preview/demo only)
router.post('/quick-transporter', authLimiter, (req: Request, res: Response) => {
  if (!config.allowDemoWorkspaces) {
    res.status(403).json({ message: 'Instant workspace creation is disabled in production mode.' });
    return;
  }
  const parsed = z
    .object({
      businessName: z.string().trim().min(2).max(160),
      name: z.string().trim().min(2).max(100),
      phone: z.string().trim().min(7).max(30),
      country: z.string().trim().max(80).default('Uganda'),
      operatingRegions: z.string().trim().max(240).optional().nullable(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Please provide business name, contact name, and phone number.' });
    return;
  }

  const d = parsed.data;
  const transporterId = newId();
  const userId = newId();
  const email = `transporter-${transporterId.slice(0, 8)}@bainz-workspace.local`;
  const internalLock = `!workspace-${Date.now()}-${transporterId}`;

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO transporters (id, businessName, contactPerson, phone, country, operatingRegions, verificationStatus)
      VALUES (?, ?, ?, ?, ?, ?, 'PENDING_VERIFICATION')
    `).run(transporterId, d.businessName, d.name, d.phone, d.country || 'Uganda', d.operatingRegions || null);

    db.prepare(`
      INSERT INTO users (id, name, email, password, role, phone, transporterId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, 'TRANSPORTER_ADMIN', ?, ?, 1, 0, 0)
    `).run(userId, d.name, email, internalLock, d.phone, transporterId);
  });
  tx();

  const token = signToken({
    sub: userId,
    email,
    role: 'TRANSPORTER_ADMIN',
    tokenVersion: 0,
    transporterId,
  });
  setAuthCookie(res, token);

  logAudit({ userId, action: 'QUICK_TRANSPORTER_ONBOARD', entity: 'Transporter', entityId: transporterId, ipAddress: getClientIp(req), metadata: { businessName: d.businessName } });

  res.status(201).json({
    token,
    user: {
      id: userId,
      name: d.name,
      email,
      role: 'TRANSPORTER_ADMIN',
      phone: d.phone,
      transporterId,
      transporterName: d.businessName,
      transporterVerificationStatus: 'PENDING_VERIFICATION',
    },
  });
});

// POST /api/auth/quick-agency — Instant clearing agency partner onboarding without sign-in friction (preview/demo only)
router.post('/quick-agency', authLimiter, (req: Request, res: Response) => {
  if (!config.allowDemoWorkspaces) {
    res.status(403).json({ message: 'Instant workspace creation is disabled in production mode.' });
    return;
  }
  const parsed = z
    .object({
      companyName: z.string().trim().min(2).max(160),
      name: z.string().trim().min(2).max(100),
      phone: z.string().trim().min(7).max(30),
      country: z.string().trim().max(80).default('Uganda'),
      borderPosts: z.string().trim().max(240).optional().nullable(),
    })
    .safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Please provide agency name, contact name, and phone number.' });
    return;
  }

  const d = parsed.data;
  const clearingAgentId = newId();
  const userId = newId();
  const email = `agency-${clearingAgentId.slice(0, 8)}@bainz-workspace.local`;
  const internalLock = `!workspace-${Date.now()}-${clearingAgentId}`;

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO clearing_agents (id, companyName, contactPerson, phone, country, borderPosts)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(clearingAgentId, d.companyName, d.name, d.phone, d.country || 'Uganda', d.borderPosts || null);

    db.prepare(`
      INSERT INTO users (id, name, email, password, role, phone, clearingAgentId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, 'CLEARING_AGENT', ?, ?, 1, 0, 0)
    `).run(userId, d.name, email, internalLock, d.phone, clearingAgentId);
  });
  tx();

  const token = signToken({
    sub: userId,
    email,
    role: 'CLEARING_AGENT',
    tokenVersion: 0,
    clearingAgentId,
  });
  setAuthCookie(res, token);

  logAudit({ userId, action: 'QUICK_AGENCY_ONBOARD', entity: 'ClearingAgent', entityId: clearingAgentId, ipAddress: getClientIp(req), metadata: { companyName: d.companyName } });

  res.status(201).json({
    token,
    user: {
      id: userId,
      name: d.name,
      email,
      role: 'CLEARING_AGENT',
      phone: d.phone,
      clearingAgentId,
      clearingAgentName: d.companyName,
    },
  });
});

// POST /api/auth/setup — One-time Initial Super Administrator Setup (zero hardcoded credentials)
router.post('/setup', authLimiter, async (req: Request, res: Response) => {
  const activeAdminCount = (
    db.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'SUPER_ADMIN' AND isActive = 1 AND password NOT LIKE '!workspace-%'`).get() as { c: number }
  ).c;
  if (activeAdminCount > 0) {
    res.status(403).json({ message: 'An active administrator already exists. Ask that administrator to create your account.' });
    return;
  }
  const parsed = setupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Please provide valid administrator details.', errors: parsed.error.flatten() });
    return;
  }
  const pwErr = validatePasswordStrength(parsed.data.password);
  if (pwErr) {
    res.status(422).json({ message: pwErr });
    return;
  }

  const id = newId();
  const hashed = await hashPassword(parsed.data.password);
  const supabaseUserId = await createSupabaseAuthUserIfConfigured({
    email: parsed.data.email,
    password: parsed.data.password,
    name: parsed.data.name,
    phone: parsed.data.phone || null,
    role: 'SUPER_ADMIN',
  });

  db.prepare(`
    INSERT INTO users (id, supabaseUserId, name, email, password, role, phone, isActive, mustChangePassword, tokenVersion)
    VALUES (?, ?, ?, ?, ?, 'SUPER_ADMIN', ?, 1, 0, 0)
  `).run(id, supabaseUserId, parsed.data.name, parsed.data.email, hashed, parsed.data.phone || null);

  void mirrorRowToSupabase('users', db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>);

  logAudit({
    userId: id,
    action: 'INITIAL_SUPER_ADMIN_SETUP',
    entity: 'User',
    entityId: id,
    ipAddress: getClientIp(req),
    metadata: { email: parsed.data.email },
  });

  const token = signToken({ sub: id, email: parsed.data.email, role: 'SUPER_ADMIN', tokenVersion: 0 });
  setAuthCookie(res, token);

  res.status(201).json({
    token,
    user: { id, supabaseUserId, name: parsed.data.name, email: parsed.data.email, role: 'SUPER_ADMIN', phone: parsed.data.phone || null },
  });
});

// POST /api/auth/register-customer — Instant Customer Portal self-registration with strict customer-scoped access
router.post('/register-customer', authLimiter, async (req: Request, res: Response) => {
  const parsed = registerCustomerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Please complete all required registration fields.', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const pwErr = validatePasswordStrength(d.password);
  if (pwErr) {
    res.status(422).json({ message: pwErr });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(d.email);
  if (existing) {
    res.status(409).json({ message: 'An account with this email already exists. Please sign in instead.' });
    return;
  }

  const customerId = newId();
  const userId = newId();
  const hashed = await hashPassword(d.password);
  const supabaseUserId = await createSupabaseAuthUserIfConfigured({
    email: d.email,
    password: d.password,
    name: d.name,
    phone: d.phone,
    role: 'CUSTOMER',
    companyName: d.companyName,
  });

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO customers (id, companyName, contactPerson, phone, email, address, city, country, billingCurrency)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'UGX')
    `).run(customerId, d.companyName, d.name, d.phone, d.email, d.address || null, d.city || null, d.country || 'Uganda');

    db.prepare(`
      INSERT INTO users (id, supabaseUserId, name, email, password, role, phone, customerId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, ?, 'CUSTOMER', ?, ?, 1, 0, 0)
    `).run(userId, supabaseUserId, d.name, d.email, hashed, d.phone, customerId);
  });
  tx();

  void mirrorRowToSupabase('customers', db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId) as Record<string, unknown>);
  void mirrorRowToSupabase('users', db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>);

  logAudit({
    userId,
    action: 'CUSTOMER_SELF_REGISTER',
    entity: 'Customer',
    entityId: customerId,
    ipAddress: getClientIp(req),
    metadata: { companyName: d.companyName, email: d.email },
  });

  dispatchNotification({
    eventType: 'BOOKING_CONFIRMATION',
    title: 'New Customer Registered',
    message: `${d.companyName} (${d.name}) registered on the Customer Portal.`,
    entityType: 'Customer',
    entityId: customerId,
    recipientRoles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'],
  });

  const token = signToken({
    sub: userId,
    email: d.email,
    role: 'CUSTOMER',
    tokenVersion: 0,
    customerId,
  });
  setAuthCookie(res, token);

  res.status(201).json({
    token,
    user: {
      id: userId,
      supabaseUserId,
      name: d.name,
      email: d.email,
      role: 'CUSTOMER',
      phone: d.phone,
      customerId,
      customerName: d.companyName,
    },
  });
});

// POST /api/auth/login
router.post('/login', authLimiter, async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ message: 'Valid email and password are required.' });
    return;
  }
  const { email, password } = parsed.data;
  const user = db
    .prepare(
      `SELECT u.*, c.companyName as customerName, t.businessName as transporterName,
              t.verificationStatus as transporterVerificationStatus,
              ca.companyName as clearingAgentName, d.name as driverProfileName
       FROM users u
       LEFT JOIN customers c ON c.id = u.customerId
       LEFT JOIN transporters t ON t.id = u.transporterId
       LEFT JOIN clearing_agents ca ON ca.id = u.clearingAgentId
       LEFT JOIN drivers d ON d.id = u.driverId
       WHERE u.email = ?`
    )
    .get(email) as
    | {
        id: string;
        name: string;
        email: string;
        password: string;
        role: UserRole;
        phone: string | null;
        isActive: number;
        mustChangePassword: number;
        tokenVersion: number;
        failedLoginAttempts: number;
        lockedUntil: string | null;
        customerId: string | null;
        transporterId: string | null;
        driverId: string | null;
        clearingAgentId: string | null;
        customerName: string | null;
        transporterName: string | null;
        transporterVerificationStatus: string | null;
        clearingAgentName: string | null;
      }
    | undefined;

  if (!user) {
    res.status(401).json({ message: 'Invalid email or password.' });
    return;
  }

  if (!user.isActive) {
    res.status(403).json({ message: 'Your account has been deactivated. Contact Bainz administration.' });
    return;
  }

  if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
    res.status(423).json({ message: 'Account temporarily locked after repeated failed attempts. Try again in 15 minutes.' });
    return;
  }

  const ok = await verifyPassword(password, user.password);
  if (!ok) {
    const attempts = (user.failedLoginAttempts || 0) + 1;
    const lockedUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
    db.prepare(`UPDATE users SET failedLoginAttempts = ?, lockedUntil = ?, updatedAt = datetime('now') WHERE id = ?`).run(
      attempts,
      lockedUntil,
      user.id
    );
    logAudit({ userId: user.id, action: 'LOGIN_FAILED', entity: 'User', entityId: user.id, ipAddress: getClientIp(req), metadata: { attempts } });
    res.status(401).json({ message: 'Invalid email or password.' });
    return;
  }

  db.prepare(`UPDATE users SET failedLoginAttempts = 0, lockedUntil = NULL, updatedAt = datetime('now') WHERE id = ?`).run(user.id);

  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: user.tokenVersion,
    customerId: user.customerId,
    transporterId: user.transporterId,
    driverId: user.driverId,
    clearingAgentId: user.clearingAgentId,
  });
  setAuthCookie(res, token);

  logAudit({ userId: user.id, action: 'LOGIN_SUCCESS', entity: 'User', entityId: user.id, ipAddress: getClientIp(req), metadata: { role: user.role } });

  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      customerId: user.customerId,
      customerName: user.customerName,
      transporterId: user.transporterId,
      transporterName: user.transporterName,
      transporterVerificationStatus: user.transporterVerificationStatus,
      driverId: user.driverId,
      clearingAgentId: user.clearingAgentId,
      clearingAgentName: user.clearingAgentName,
      mustChangePassword: Boolean(user.mustChangePassword),
    },
  });
});

router.post('/logout', authenticate, (req: AuthedRequest, res: Response) => {
  res.clearCookie('bcl_token', {
    httpOnly: true,
    sameSite: config.isProduction ? 'none' : 'lax',
    secure: config.isProduction,
    partitioned: config.isProduction,
  });
  logAudit({ userId: req.user?.id, action: 'LOGOUT', entity: 'User', entityId: req.user?.id, ipAddress: getClientIp(req) });
  res.json({ message: 'Signed out successfully' });
});

router.get('/me', authenticate, (req: AuthedRequest, res: Response) => {
  const row = db
    .prepare(
      `SELECT u.id, u.supabaseUserId, u.name, u.email, u.role, u.phone, u.avatarUrl, u.customerId, u.transporterId, u.driverId, u.clearingAgentId, u.mustChangePassword,
              c.companyName as customerName, t.businessName as transporterName, t.verificationStatus as transporterVerificationStatus,
              ca.companyName as clearingAgentName, d.name as driverProfileName
       FROM users u
       LEFT JOIN customers c ON c.id = u.customerId
       LEFT JOIN transporters t ON t.id = u.transporterId
       LEFT JOIN clearing_agents ca ON ca.id = u.clearingAgentId
       LEFT JOIN drivers d ON d.id = u.driverId
       WHERE u.id = ?`
    )
    .get(req.user!.id);
  res.json(row);
});

router.post('/change-password', authenticate, async (req: AuthedRequest, res: Response) => {
  const parsed = changePasswordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Please provide current and new passwords.' });
    return;
  }
  const pwErr = validatePasswordStrength(parsed.data.newPassword);
  if (pwErr) {
    res.status(422).json({ message: pwErr });
    return;
  }
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.id) as {
    id: string;
    supabaseUserId: string | null;
    email: string;
    role: UserRole;
    password: string;
    tokenVersion: number;
    customerId: string | null;
    transporterId: string | null;
    driverId: string | null;
    clearingAgentId: string | null;
  };

  const match = await verifyPassword(parsed.data.currentPassword, user.password);
  if (!match) {
    res.status(400).json({ message: 'Current password is incorrect.' });
    return;
  }

  const nextVersion = (user.tokenVersion || 0) + 1;
  const hashed = await hashPassword(parsed.data.newPassword);
  db.prepare(`UPDATE users SET password = ?, mustChangePassword = 0, tokenVersion = ?, updatedAt = datetime('now') WHERE id = ?`).run(
    hashed,
    nextVersion,
    user.id
  );

  void updateSupabaseAuthUserIfConfigured({
    supabaseUserId: user.supabaseUserId,
    password: parsed.data.newPassword,
  });
  void mirrorRowToSupabase('users', db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as Record<string, unknown>);

  const token = signToken({
    sub: user.id,
    email: user.email,
    role: user.role,
    tokenVersion: nextVersion,
    customerId: user.customerId,
    transporterId: user.transporterId,
    driverId: user.driverId,
    clearingAgentId: user.clearingAgentId,
  });
  setAuthCookie(res, token);
  logAudit({ userId: user.id, action: 'PASSWORD_CHANGED', entity: 'User', entityId: user.id, ipAddress: getClientIp(req) });
  res.json({ message: 'Password updated successfully.', token });
});

export default router;
