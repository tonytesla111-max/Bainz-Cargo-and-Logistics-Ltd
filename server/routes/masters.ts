import { Router, type Response } from 'express';
import { z } from 'zod';
import { USER_ROLES, VEHICLE_TYPES } from '../config.ts';
import { db, newId } from '../db.ts';
import { authenticate, authorize, type AuthedRequest } from '../middleware/auth.ts';
import {
  getClientIp,
  hashPassword,
  logActivity,
  validatePasswordStrength,
} from '../utils/security.ts';

const router = Router();

// ── COMPANIES ────────────────────────────────────────────────────────────────
const companySchema = z.object({
  name: z.string().trim().min(2).max(200),
  type: z.enum(['SHIPPER', 'TRANSPORTER', 'BROKER', 'CONSIGNEE', 'BOTH']),
  tin: z.string().trim().max(60).optional().nullable(),
  registrationNo: z.string().trim().max(80).optional().nullable(),
  address: z.string().trim().max(240).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  district: z.string().trim().max(100).optional().nullable(),
  country: z.string().trim().max(80).default('Uganda'),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal('')),
  contactPerson: z.string().trim().max(120).optional().nullable(),
});

router.get('/companies', authenticate, (req: AuthedRequest, res: Response) => {
  const { search, type } = req.query as { search?: string; type?: string };
  const conditions: string[] = ['isActive = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'TRANSPORTER' && req.user!.companyId) {
    conditions.push('id = ?');
    params.push(req.user!.companyId);
  }
  if (type) {
    conditions.push('type = ?');
    params.push(type);
  }
  if (search) {
    conditions.push('(name LIKE ? OR city LIKE ? OR tin LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const rows = db
    .prepare(`SELECT * FROM companies WHERE ${conditions.join(' AND ')} ORDER BY name ASC`)
    .all(...params);
  res.json({ data: rows, total: rows.length });
});

router.post(
  '/companies',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = companySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid company data', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const id = newId();
    db.prepare(`
      INSERT INTO companies (id, name, type, tin, registrationNo, address, city, district, country, phone, email, contactPerson)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      d.name,
      d.type,
      d.tin || null,
      d.registrationNo || null,
      d.address || null,
      d.city || null,
      d.district || null,
      d.country || 'Uganda',
      d.phone || null,
      d.email || null,
      d.contactPerson || null
    );
    logActivity({ userId: req.user!.id, action: 'CREATE', entity: 'Company', entityId: id, ipAddress: getClientIp(req), metadata: { name: d.name, type: d.type } });
    res.status(201).json(db.prepare('SELECT * FROM companies WHERE id = ?').get(id));
  }
);

router.put(
  '/companies/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = companySchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid company update', errors: parsed.error.flatten() });
      return;
    }
    const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
    if (entries.length === 0) {
      res.json(db.prepare('SELECT * FROM companies WHERE id = ?').get(req.params.id));
      return;
    }
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    db.prepare(`UPDATE companies SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([, v]) => (v === '' ? null : v)),
      req.params.id
    );
    logActivity({ userId: req.user!.id, action: 'UPDATE', entity: 'Company', entityId: req.params.id, ipAddress: getClientIp(req) });
    res.json(db.prepare('SELECT * FROM companies WHERE id = ?').get(req.params.id));
  }
);

router.delete(
  '/companies/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN'),
  (req: AuthedRequest, res: Response) => {
    db.prepare(`UPDATE companies SET isActive = 0, updatedAt = datetime('now') WHERE id = ?`).run(req.params.id);
    logActivity({ userId: req.user!.id, action: 'DEACTIVATE', entity: 'Company', entityId: req.params.id, ipAddress: getClientIp(req) });
    res.json({ message: 'Company deactivated' });
  }
);

// ── FLEET / VEHICLES ─────────────────────────────────────────────────────────
const vehicleSchema = z.object({
  registrationNo: z.string().trim().min(3).max(30),
  type: z.enum(VEHICLE_TYPES),
  capacityTonnes: z.coerce.number().positive(),
  bodyType: z.string().trim().max(80).optional().nullable(),
  make: z.string().trim().max(60).optional().nullable(),
  model: z.string().trim().max(60).optional().nullable(),
  year: z.coerce.number().int().min(1980).max(2035).optional().nullable(),
  insuranceExpiry: z.string().optional().nullable(),
  fitnessExpiry: z.string().optional().nullable(),
  comesaPermitExpiry: z.string().optional().nullable(),
  status: z.enum(['AVAILABLE', 'IN_TRANSIT', 'MAINTENANCE', 'OUT_OF_SERVICE']).default('AVAILABLE'),
  companyId: z.string().optional().nullable(),
});

router.get('/fleet', authenticate, (req: AuthedRequest, res: Response) => {
  const { search, status } = req.query as { search?: string; status?: string };
  const conditions: string[] = ['v.isActive = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'TRANSPORTER' && req.user!.companyId) {
    conditions.push('v.companyId = ?');
    params.push(req.user!.companyId);
  }
  if (status) {
    conditions.push('v.status = ?');
    params.push(status);
  }
  if (search) {
    conditions.push('(v.registrationNo LIKE ? OR v.make LIKE ? OR v.model LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const rows = db
    .prepare(`
      SELECT v.*, c.name as companyName,
             g.deviceImei as gpsImei, g.lastLat, g.lastLng, g.lastSpeedKmh, g.lastPingAt,
             (SELECT COUNT(*) FROM shipments s WHERE s.vehicleId = v.id) as tripCount
      FROM vehicles v
      LEFT JOIN companies c ON c.id = v.companyId
      LEFT JOIN gps_devices g ON g.vehicleId = v.id
      WHERE ${conditions.join(' AND ')}
      ORDER BY v.registrationNo ASC
    `)
    .all(...params);
  res.json({ data: rows, total: rows.length });
});

router.post(
  '/fleet',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = vehicleSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid vehicle details', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const id = newId();
    try {
      db.prepare(`
        INSERT INTO vehicles (id, registrationNo, type, capacityTonnes, bodyType, make, model, year, insuranceExpiry, fitnessExpiry, comesaPermitExpiry, status, companyId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        d.registrationNo.toUpperCase(),
        d.type,
        d.capacityTonnes,
        d.bodyType || null,
        d.make || null,
        d.model || null,
        d.year || null,
        d.insuranceExpiry || null,
        d.fitnessExpiry || null,
        d.comesaPermitExpiry || null,
        d.status,
        d.companyId || null
      );
      logActivity({ userId: req.user!.id, action: 'CREATE', entity: 'Vehicle', entityId: id, ipAddress: getClientIp(req), metadata: { registrationNo: d.registrationNo } });
      res.status(201).json(db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id));
    } catch {
      res.status(409).json({ message: 'A vehicle with this registration number already exists.' });
    }
  }
);

router.put(
  '/fleet/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = vehicleSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid vehicle update', errors: parsed.error.flatten() });
      return;
    }
    const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
    if (entries.length === 0) {
      res.json(db.prepare('SELECT * FROM vehicles WHERE id = ?').get(req.params.id));
      return;
    }
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    db.prepare(`UPDATE vehicles SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([k, v]) => (k === 'registrationNo' && typeof v === 'string' ? v.toUpperCase() : v === '' ? null : v)),
      req.params.id
    );
    logActivity({ userId: req.user!.id, action: 'UPDATE', entity: 'Vehicle', entityId: req.params.id, ipAddress: getClientIp(req) });
    res.json(db.prepare('SELECT * FROM vehicles WHERE id = ?').get(req.params.id));
  }
);

router.delete(
  '/fleet/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN'),
  (req: AuthedRequest, res: Response) => {
    db.prepare(`UPDATE vehicles SET isActive = 0, updatedAt = datetime('now') WHERE id = ?`).run(req.params.id);
    logActivity({ userId: req.user!.id, action: 'DEACTIVATE', entity: 'Vehicle', entityId: req.params.id, ipAddress: getClientIp(req) });
    res.json({ message: 'Vehicle deactivated' });
  }
);

// ── DRIVERS ──────────────────────────────────────────────────────────────────
const driverSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(30),
  licenseNo: z.string().trim().min(3).max(60),
  licenseClass: z.string().trim().max(40).optional().nullable(),
  licenseExpiry: z.string().optional().nullable(),
  nationalIdOrPassport: z.string().trim().max(60).optional().nullable(),
  address: z.string().trim().max(200).optional().nullable(),
  city: z.string().trim().max(80).optional().nullable(),
  district: z.string().trim().max(80).optional().nullable(),
  country: z.string().trim().max(80).default('Uganda'),
  emergencyContact: z.string().trim().max(80).optional().nullable(),
  status: z.enum(['AVAILABLE', 'ON_TRIP', 'OFF_DUTY']).default('AVAILABLE'),
  companyId: z.string().optional().nullable(),
});

router.get('/drivers', authenticate, (req: AuthedRequest, res: Response) => {
  const { search } = req.query as { search?: string };
  const conditions: string[] = ['d.isActive = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'TRANSPORTER' && req.user!.companyId) {
    conditions.push('d.companyId = ?');
    params.push(req.user!.companyId);
  }
  if (search) {
    conditions.push('(d.name LIKE ? OR d.phone LIKE ? OR d.licenseNo LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const rows = db
    .prepare(`
      SELECT d.*, c.name as companyName,
             (SELECT COUNT(*) FROM shipments s WHERE s.driverId = d.id) as assignedTrips
      FROM drivers d
      LEFT JOIN companies c ON c.id = d.companyId
      WHERE ${conditions.join(' AND ')}
      ORDER BY d.name ASC
    `)
    .all(...params);
  res.json({ data: rows, total: rows.length });
});

router.post(
  '/drivers',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = driverSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid driver details', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const id = newId();
    try {
      db.prepare(`
        INSERT INTO drivers (id, name, phone, licenseNo, licenseClass, licenseExpiry, nationalIdOrPassport, address, city, district, country, emergencyContact, status, companyId)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        d.name,
        d.phone,
        d.licenseNo,
        d.licenseClass || null,
        d.licenseExpiry || null,
        d.nationalIdOrPassport || null,
        d.address || null,
        d.city || null,
        d.district || null,
        d.country || 'Uganda',
        d.emergencyContact || null,
        d.status,
        d.companyId || null
      );
      logActivity({ userId: req.user!.id, action: 'CREATE', entity: 'Driver', entityId: id, ipAddress: getClientIp(req), metadata: { name: d.name } });
      res.status(201).json(db.prepare('SELECT * FROM drivers WHERE id = ?').get(id));
    } catch {
      res.status(409).json({ message: 'A driver with this phone number or driving permit number already exists.' });
    }
  }
);

router.put(
  '/drivers/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = driverSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid driver update', errors: parsed.error.flatten() });
      return;
    }
    const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
    if (entries.length === 0) {
      res.json(db.prepare('SELECT * FROM drivers WHERE id = ?').get(req.params.id));
      return;
    }
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    db.prepare(`UPDATE drivers SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([, v]) => (v === '' ? null : v)),
      req.params.id
    );
    logActivity({ userId: req.user!.id, action: 'UPDATE', entity: 'Driver', entityId: req.params.id, ipAddress: getClientIp(req) });
    res.json(db.prepare('SELECT * FROM drivers WHERE id = ?').get(req.params.id));
  }
);

router.delete(
  '/drivers/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN'),
  (req: AuthedRequest, res: Response) => {
    db.prepare(`UPDATE drivers SET isActive = 0, updatedAt = datetime('now') WHERE id = ?`).run(req.params.id);
    logActivity({ userId: req.user!.id, action: 'DEACTIVATE', entity: 'Driver', entityId: req.params.id, ipAddress: getClientIp(req) });
    res.json({ message: 'Driver deactivated' });
  }
);

// ── ROUTES (Uganda & East Africa Corridors) ──────────────────────────────────
const routeSchema = z.object({
  name: z.string().trim().min(2).max(160),
  originCity: z.string().trim().min(2).max(100),
  originCountry: z.string().trim().min(2).max(80).default('Uganda'),
  destCity: z.string().trim().min(2).max(100),
  destCountry: z.string().trim().min(2).max(80).default('Uganda'),
  borderPosts: z.string().trim().max(160).optional().nullable(),
  distanceKm: z.coerce.number().positive().optional().nullable(),
  estimatedDays: z.coerce.number().int().positive().optional().nullable(),
  isCrossBorder: z.boolean().optional(),
});

router.get('/routes', authenticate, (_req: AuthedRequest, res: Response) => {
  const rows = db.prepare('SELECT * FROM routes WHERE isActive = 1 ORDER BY isCrossBorder DESC, name ASC').all();
  res.json({ data: rows });
});

router.post(
  '/routes',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = routeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid route data', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const id = newId();
    const crossBorder = d.isCrossBorder ?? d.originCountry.toLowerCase() !== d.destCountry.toLowerCase();
    db.prepare(`
      INSERT INTO routes (id, name, originCity, originCountry, destCity, destCountry, borderPosts, distanceKm, estimatedDays, isCrossBorder)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      d.name,
      d.originCity,
      d.originCountry,
      d.destCity,
      d.destCountry,
      d.borderPosts || null,
      d.distanceKm ?? null,
      d.estimatedDays ?? null,
      crossBorder ? 1 : 0
    );
    logActivity({ userId: req.user!.id, action: 'CREATE', entity: 'Route', entityId: id, ipAddress: getClientIp(req), metadata: { name: d.name } });
    res.status(201).json(db.prepare('SELECT * FROM routes WHERE id = ?').get(id));
  }
);

router.put(
  '/routes/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = routeSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid route update', errors: parsed.error.flatten() });
      return;
    }
    const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
    if (entries.length === 0) {
      res.json(db.prepare('SELECT * FROM routes WHERE id = ?').get(req.params.id));
      return;
    }
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    db.prepare(`UPDATE routes SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([k, v]) => (k === 'isCrossBorder' ? (v ? 1 : 0) : v === '' ? null : v)),
      req.params.id
    );
    logActivity({ userId: req.user!.id, action: 'UPDATE', entity: 'Route', entityId: req.params.id, ipAddress: getClientIp(req) });
    res.json(db.prepare('SELECT * FROM routes WHERE id = ?').get(req.params.id));
  }
);

router.delete(
  '/routes/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN'),
  (req: AuthedRequest, res: Response) => {
    db.prepare(`UPDATE routes SET isActive = 0, updatedAt = datetime('now') WHERE id = ?`).run(req.params.id);
    logActivity({ userId: req.user!.id, action: 'DEACTIVATE', entity: 'Route', entityId: req.params.id, ipAddress: getClientIp(req) });
    res.json({ message: 'Route archived' });
  }
);

// ── GOODS TYPES ──────────────────────────────────────────────────────────────
const goodsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(300).optional().nullable(),
  isHazardous: z.boolean().default(false),
  isPerishable: z.boolean().default(false),
});

router.get('/goods', authenticate, (_req: AuthedRequest, res: Response) => {
  res.json({ data: db.prepare('SELECT * FROM goods_types ORDER BY name ASC').all() });
});

router.post(
  '/goods',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = goodsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid goods type', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const id = newId();
    try {
      db.prepare(`
        INSERT INTO goods_types (id, name, description, isHazardous, isPerishable)
        VALUES (?, ?, ?, ?, ?)
      `).run(id, d.name, d.description || null, d.isHazardous ? 1 : 0, d.isPerishable ? 1 : 0);
      logActivity({ userId: req.user!.id, action: 'CREATE', entity: 'GoodsType', entityId: id, ipAddress: getClientIp(req) });
      res.status(201).json(db.prepare('SELECT * FROM goods_types WHERE id = ?').get(id));
    } catch {
      res.status(409).json({ message: 'A cargo type with this name already exists.' });
    }
  }
);

// ── FREIGHT RATES ────────────────────────────────────────────────────────────
const rateSchema = z.object({
  routeId: z.string().min(1),
  vehicleType: z.enum(VEHICLE_TYPES),
  pricingModel: z.enum(['FLAT', 'PER_TONNE', 'PER_KM']).default('FLAT'),
  rateAmount: z.coerce.number().positive(),
  currency: z.enum(['UGX', 'USD', 'KES', 'TZS', 'RWF']).default('UGX'),
  notes: z.string().trim().max(300).optional().nullable(),
});

router.get('/rates', authenticate, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(`
      SELECT fr.*, r.name as routeName, r.originCity, r.originCountry, r.destCity, r.destCountry, r.distanceKm
      FROM freight_rates fr
      JOIN routes r ON r.id = fr.routeId
      WHERE fr.isActive = 1
      ORDER BY r.name ASC, fr.vehicleType ASC
    `)
    .all();
  res.json({ data: rows });
});

router.post(
  '/rates',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = rateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid freight rate', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const id = newId();
    db.prepare(`
      INSERT INTO freight_rates (id, routeId, vehicleType, pricingModel, rateAmount, currency, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(id, d.routeId, d.vehicleType, d.pricingModel, d.rateAmount, d.currency, d.notes || null);
    logActivity({ userId: req.user!.id, action: 'CREATE', entity: 'FreightRate', entityId: id, ipAddress: getClientIp(req) });
    res.status(201).json(db.prepare('SELECT * FROM freight_rates WHERE id = ?').get(id));
  }
);

router.delete(
  '/rates/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    db.prepare(`UPDATE freight_rates SET isActive = 0, updatedAt = datetime('now') WHERE id = ?`).run(req.params.id);
    logActivity({ userId: req.user!.id, action: 'DEACTIVATE', entity: 'FreightRate', entityId: req.params.id, ipAddress: getClientIp(req) });
    res.json({ message: 'Rate card deactivated' });
  }
);

// ── USERS (RBAC hardened — no hardcoded default password) ────────────────────
const createUserSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8).max(128),
  role: z.enum(USER_ROLES),
  phone: z.string().trim().max(30).optional().nullable(),
  companyId: z.string().optional().nullable(),
  mustChangePassword: z.boolean().default(true),
});

const updateUserSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  role: z.enum(USER_ROLES).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  companyId: z.string().optional().nullable(),
  isActive: z.boolean().optional(),
});

router.get('/users', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(`
      SELECT u.id, u.name, u.email, u.role, u.phone, u.isActive, u.mustChangePassword, u.companyId, u.createdAt,
             c.name as companyName
      FROM users u
      LEFT JOIN companies c ON c.id = u.companyId
      ORDER BY u.createdAt DESC
    `)
    .all();
  res.json({ data: rows, total: rows.length });
});

router.post('/users', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), async (req: AuthedRequest, res: Response) => {
  const parsed = createUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid user details — a strong password is required.', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (req.user!.role === 'ADMIN' && d.role === 'SUPER_ADMIN') {
    res.status(403).json({ message: 'Only Super Administrators can assign the SUPER_ADMIN role.' });
    return;
  }
  const pwErr = validatePasswordStrength(d.password);
  if (pwErr) {
    res.status(422).json({ message: pwErr });
    return;
  }

  const id = newId();
  const hashed = await hashPassword(d.password);
  try {
    db.prepare(`
      INSERT INTO users (id, name, email, password, role, phone, companyId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 0)
    `).run(id, d.name, d.email, hashed, d.role, d.phone || null, d.companyId || null, d.mustChangePassword ? 1 : 0);

    logActivity({ userId: req.user!.id, action: 'CREATE_USER', entity: 'User', entityId: id, ipAddress: getClientIp(req), metadata: { email: d.email, role: d.role } });
    res.status(201).json(
      db
        .prepare('SELECT id, name, email, role, phone, isActive, mustChangePassword, companyId, createdAt FROM users WHERE id = ?')
        .get(id)
    );
  } catch {
    res.status(409).json({ message: 'A user with this email already exists.' });
  }
});

router.put('/users/:id', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), (req: AuthedRequest, res: Response) => {
  const parsed = updateUserSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid user update', errors: parsed.error.flatten() });
    return;
  }
  const target = db.prepare('SELECT id, role FROM users WHERE id = ?').get(req.params.id) as
    | { id: string; role: string }
    | undefined;
  if (!target) {
    res.status(404).json({ message: 'User not found' });
    return;
  }
  if (req.user!.role === 'ADMIN' && (target.role === 'SUPER_ADMIN' || parsed.data.role === 'SUPER_ADMIN')) {
    res.status(403).json({ message: 'Insufficient permissions to modify Super Administrator accounts.' });
    return;
  }
  if (req.params.id === req.user!.id && parsed.data.isActive === false) {
    res.status(400).json({ message: 'You cannot deactivate your own active account.' });
    return;
  }

  const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    // Bump tokenVersion if deactivating or changing role so old sessions immediately revoke
    const bumpToken = parsed.data.isActive === false || parsed.data.role !== undefined ? ', tokenVersion = tokenVersion + 1' : '';
    db.prepare(`UPDATE users SET ${sets}${bumpToken}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([k, v]) => (k === 'isActive' ? (v ? 1 : 0) : v === '' ? null : v)),
      req.params.id
    );
  }

  logActivity({ userId: req.user!.id, action: 'UPDATE_USER', entity: 'User', entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
  res.json(
    db
      .prepare('SELECT id, name, email, role, phone, isActive, mustChangePassword, companyId, createdAt FROM users WHERE id = ?')
      .get(req.params.id)
  );
});

export default router;
