import { Router, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import {
  CARGO_SCOPES,
  CUSTOMS_STATUSES,
  DOCS_UPLOAD_DIR,
  DOCUMENT_TYPES,
  SHIPMENT_STATUSES,
} from '../config.ts';
import { db, newId } from '../db.ts';
import {
  authenticate,
  authorize,
  canUserAccessShipment,
  publicTrackLimiter,
  uploadLimiter,
  type AuthedRequest,
} from '../middleware/auth.ts';
import {
  generateShipmentNumber,
  generateTrackingNumber,
  getClientIp,
  logActivity,
  verifyFileMagicBytes,
} from '../utils/security.ts';

const router = Router();

const docStorage = multer.diskStorage({
  destination: DOCS_UPLOAD_DIR,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    cb(null, `doc-${newId()}${ext}`);
  },
});

const uploadDoc = multer({
  storage: docStorage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

const createShipmentSchema = z.object({
  shipperCompanyId: z.string().min(1),
  consigneeName: z.string().trim().max(160).optional().nullable(),
  consigneePhone: z.string().trim().max(40).optional().nullable(),
  routeId: z.string().optional().nullable(),
  vehicleId: z.string().optional().nullable(),
  driverId: z.string().optional().nullable(),
  goodsTypeId: z.string().optional().nullable(),
  cargoScope: z.enum(CARGO_SCOPES).default('DOMESTIC'),
  originCity: z.string().trim().min(2).max(100),
  originCountry: z.string().trim().default('Uganda'),
  destCity: z.string().trim().min(2).max(100),
  destCountry: z.string().trim().default('Uganda'),
  borderPost: z.string().trim().max(120).optional().nullable(),
  customsStatus: z.enum(CUSTOMS_STATUSES).optional(),
  customsReference: z.string().trim().max(100).optional().nullable(),
  waybillNo: z.string().trim().max(100).optional().nullable(),
  weightKg: z.coerce.number().positive().optional().nullable(),
  weightUnit: z.enum(['kg', 'tonnes']).default('kg'),
  quantity: z.coerce.number().int().min(1).default(1),
  freightAmount: z.coerce.number().min(0).optional().nullable(),
  currency: z.enum(['UGX', 'USD', 'KES', 'TZS', 'RWF']).default('UGX'),
  loadingDate: z.string().min(4),
  expectedDelivery: z.string().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const updateShipmentSchema = z.object({
  status: z.enum(SHIPMENT_STATUSES).optional(),
  vehicleId: z.string().optional().nullable(),
  driverId: z.string().optional().nullable(),
  consigneeName: z.string().trim().max(160).optional().nullable(),
  consigneePhone: z.string().trim().max(40).optional().nullable(),
  cargoScope: z.enum(CARGO_SCOPES).optional(),
  borderPost: z.string().trim().max(120).optional().nullable(),
  customsStatus: z.enum(CUSTOMS_STATUSES).optional(),
  customsReference: z.string().trim().max(100).optional().nullable(),
  waybillNo: z.string().trim().max(100).optional().nullable(),
  expectedDelivery: z.string().optional().nullable(),
  freightAmount: z.coerce.number().min(0).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const trackingEventSchema = z.object({
  status: z.enum(SHIPMENT_STATUSES),
  location: z.string().trim().min(2).max(200),
  city: z.string().trim().max(100).optional().nullable(),
  country: z.string().trim().max(80).optional().nullable(),
  latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
  longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  isPublic: z.boolean().default(true),
});

// ── PUBLIC CUSTOMER TRACKING PORTAL (No login, rate-limited, strict PII redaction) ──
router.get('/public/track/:trackingNumber', publicTrackLimiter, (req: Request, res: Response) => {
  const code = String(req.params.trackingNumber || '').trim().toUpperCase();
  if (code.length < 5 || code.length > 40) {
    res.status(400).json({ message: 'Please enter a valid tracking number.' });
    return;
  }

  const shipment = db
    .prepare(`
      SELECT s.trackingNumber, s.cargoScope, s.originCity, s.originCountry, s.destCity, s.destCountry,
             s.borderPost, s.customsStatus, s.status, s.loadingDate, s.expectedDelivery, s.actualDelivery,
             s.weightKg, s.weightUnit, s.quantity, s.updatedAt,
             g.name as cargoCategory
      FROM shipments s
      LEFT JOIN goods_types g ON g.id = s.goodsTypeId
      WHERE UPPER(s.trackingNumber) = ?
    `)
    .get(code) as Record<string, unknown> | undefined;

  if (!shipment) {
    res.status(404).json({ message: 'No shipment found matching that tracking number.' });
    return;
  }

  // Only expose customer-authorized public tracking milestones (never internal notes, driver phone, pricing, or shipper PII)
  const events = db
    .prepare(`
      SELECT id, status, location, city, country, latitude, longitude, notes, recordedAt
      FROM tracking_events
      WHERE shipmentId = (SELECT id FROM shipments WHERE UPPER(trackingNumber) = ?)
        AND isPublic = 1
      ORDER BY recordedAt DESC
    `)
    .all(code);

  const branding = db
    .prepare('SELECT companyName, logoUrl, phone, email, website, timezone FROM company_settings WHERE id = ?')
    .get('default');

  res.json({
    branding,
    shipment,
    timeline: events,
  });
});

// ── AUTHENTICATED SHIPMENT ENDPOINTS ─────────────────────────────────────────
router.get('/shipments', authenticate, (req: AuthedRequest, res: Response) => {
  const { status, scope, search } = req.query as { status?: string; scope?: string; search?: string };
  const conditions: string[] = ['1 = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'TRANSPORTER' && req.user!.companyId) {
    conditions.push('(s.shipperCompanyId = ? OR q.transporterId = ? OR v.companyId = ?)');
    params.push(req.user!.companyId, req.user!.companyId, req.user!.companyId);
  }
  if (status) {
    conditions.push('s.status = ?');
    params.push(status);
  }
  if (scope) {
    conditions.push('s.cargoScope = ?');
    params.push(scope);
  }
  if (search) {
    conditions.push(
      '(s.shipmentNumber LIKE ? OR s.trackingNumber LIKE ? OR s.originCity LIKE ? OR s.destCity LIKE ? OR c.name LIKE ?)'
    );
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }

  const rows = db
    .prepare(`
      SELECT s.*,
             c.name as shipperName,
             v.registrationNo as vehicleReg, v.type as vehicleType,
             d.name as driverName, d.phone as driverPhone,
             g.name as goodsTypeName,
             (SELECT COUNT(*) FROM tracking_events te WHERE te.shipmentId = s.id) as eventCount,
             (SELECT COUNT(*) FROM shipment_documents sd WHERE sd.shipmentId = s.id) as documentCount,
             (SELECT COUNT(*) FROM shipment_documents sd WHERE sd.shipmentId = s.id AND sd.docType = 'POD') as podCount
      FROM shipments s
      JOIN companies c ON c.id = s.shipperCompanyId
      LEFT JOIN quotes q ON q.id = s.quoteId
      LEFT JOIN vehicles v ON v.id = s.vehicleId
      LEFT JOIN drivers d ON d.id = s.driverId
      LEFT JOIN goods_types g ON g.id = s.goodsTypeId
      WHERE ${conditions.join(' AND ')}
      ORDER BY s.createdAt DESC
    `)
    .all(...params);

  res.json({ data: rows, total: rows.length });
});

router.get('/shipments/:id', authenticate, (req: AuthedRequest, res: Response) => {
  if (!canUserAccessShipment(req.user!, req.params.id)) {
    res.status(403).json({ message: 'Access denied to this shipment record.' });
    return;
  }

  const shipment = db
    .prepare(`
      SELECT s.*,
             c.name as shipperName, c.phone as shipperPhone, c.email as shipperEmail,
             v.registrationNo as vehicleReg, v.type as vehicleType, v.make as vehicleMake, v.model as vehicleModel,
             d.name as driverName, d.phone as driverPhone, d.licenseNo as driverLicense,
             g.name as goodsTypeName,
             r.name as routeName, r.distanceKm as routeDistanceKm,
             u.name as createdByName
      FROM shipments s
      JOIN companies c ON c.id = s.shipperCompanyId
      LEFT JOIN vehicles v ON v.id = s.vehicleId
      LEFT JOIN drivers d ON d.id = s.driverId
      LEFT JOIN goods_types g ON g.id = s.goodsTypeId
      LEFT JOIN routes r ON r.id = s.routeId
      LEFT JOIN users u ON u.id = s.createdById
      WHERE s.id = ?
    `)
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!shipment) {
    res.status(404).json({ message: 'Shipment not found' });
    return;
  }

  const trackingEvents = db
    .prepare(`
      SELECT te.*, u.name as recordedByName
      FROM tracking_events te
      LEFT JOIN users u ON u.id = te.recordedById
      WHERE te.shipmentId = ?
      ORDER BY te.recordedAt DESC
    `)
    .all(req.params.id);

  const documents = db
    .prepare(`
      SELECT sd.*, u.name as uploadedByName
      FROM shipment_documents sd
      LEFT JOIN users u ON u.id = sd.uploadedById
      WHERE sd.shipmentId = ?
      ORDER BY sd.createdAt DESC
    `)
    .all(req.params.id);

  const invoices = db
    .prepare('SELECT id, invoiceNumber, totalAmount, paidAmount, balanceDue, currency, status, invoiceDate FROM invoices WHERE shipmentId = ?')
    .all(req.params.id);

  const expenses = db
    .prepare('SELECT id, category, amount, currency, paymentMethod, referenceNumber, expenseDate, description FROM expenses WHERE shipmentId = ? ORDER BY expenseDate DESC')
    .all(req.params.id) as Array<{ amount: number }>;

  const totalExpenses = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const revenue = Number(shipment.freightAmount || 0);

  let gps = null;
  if (shipment.vehicleId) {
    gps = db
      .prepare('SELECT deviceImei, provider, lastLat, lastLng, lastSpeedKmh, lastPingAt FROM gps_devices WHERE vehicleId = ?')
      .get(shipment.vehicleId);
  }

  res.json({
    ...shipment,
    trackingEvents,
    documents,
    invoices,
    expenses,
    gps,
    profitability: {
      revenue,
      totalExpenses,
      netProfit: revenue - totalExpenses,
      marginPct: revenue > 0 ? Number((((revenue - totalExpenses) / revenue) * 100).toFixed(1)) : 0,
    },
  });
});

router.post(
  '/shipments',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR'),
  (req: AuthedRequest, res: Response) => {
    const parsed = createShipmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid shipment booking data', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const id = newId();
    const shipmentNumber = generateShipmentNumber();
    const trackingNumber = generateTrackingNumber();
    const customsStatus =
      d.customsStatus || (d.cargoScope === 'DOMESTIC' ? 'NOT_REQUIRED' : 'DOCUMENTS_PENDING');

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO shipments (
          id, shipmentNumber, trackingNumber, shipperCompanyId, consigneeName, consigneePhone,
          routeId, vehicleId, driverId, goodsTypeId, cargoScope, originCity, originCountry,
          destCity, destCountry, borderPost, customsStatus, customsReference, waybillNo,
          weightKg, weightUnit, quantity, freightAmount, currency, loadingDate, expectedDelivery,
          status, notes, createdById
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKING_RECEIVED', ?, ?)
      `).run(
        id, shipmentNumber, trackingNumber, d.shipperCompanyId, d.consigneeName || null,
        d.consigneePhone || null, d.routeId || null, d.vehicleId || null, d.driverId || null,
        d.goodsTypeId || null, d.cargoScope, d.originCity, d.originCountry, d.destCity,
        d.destCountry, d.borderPost || null, customsStatus, d.customsReference || null,
        d.waybillNo || null, d.weightKg ?? null, d.weightUnit, d.quantity, d.freightAmount ?? null,
        d.currency, d.loadingDate, d.expectedDelivery || null, d.notes || null, req.user!.id
      );

      db.prepare(`
        INSERT INTO tracking_events (id, shipmentId, status, location, city, country, notes, isPublic, recordedById)
        VALUES (?, ?, 'BOOKING_RECEIVED', ?, ?, ?, ?, 1, ?)
      `).run(
        newId(),
        id,
        `${d.originCity} Operations Desk`,
        d.originCity,
        d.originCountry,
        'Cargo booking registered with Bainz Cargo & Logistics Ltd',
        req.user!.id
      );
    });
    tx();

    logActivity({
      userId: req.user!.id,
      action: 'CREATE',
      entity: 'Shipment',
      entityId: id,
      ipAddress: getClientIp(req),
      metadata: { shipmentNumber, trackingNumber },
    });

    res.status(201).json(db.prepare('SELECT * FROM shipments WHERE id = ?').get(id));
  }
);

router.put(
  '/shipments/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR'),
  (req: AuthedRequest, res: Response) => {
    const parsed = updateShipmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid shipment update', errors: parsed.error.flatten() });
      return;
    }
    const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
    if (entries.length === 0) {
      res.json(db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id));
      return;
    }

    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    const actualDelivPatch =
      parsed.data.status === 'DELIVERED' ? `, actualDelivery = COALESCE(actualDelivery, datetime('now'))` : '';

    db.prepare(`UPDATE shipments SET ${sets}${actualDelivPatch}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([, v]) => (v === '' ? null : v)),
      req.params.id
    );

    // Sync vehicle/driver active status cleanly on dispatch
    if (parsed.data.vehicleId && ['DISPATCHED', 'IN_TRANSIT'].includes(parsed.data.status || '')) {
      db.prepare(`UPDATE vehicles SET status = 'IN_TRANSIT' WHERE id = ?`).run(parsed.data.vehicleId);
    }
    if (parsed.data.driverId && ['DISPATCHED', 'IN_TRANSIT'].includes(parsed.data.status || '')) {
      db.prepare(`UPDATE drivers SET status = 'ON_TRIP' WHERE id = ?`).run(parsed.data.driverId);
    }

    const updated = db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id);
    const io = req.app.get('io');
    if (io) io.to(`shipment_${req.params.id}`).emit('shipment_updated', updated);

    logActivity({
      userId: req.user!.id,
      action: 'UPDATE',
      entity: 'Shipment',
      entityId: req.params.id,
      ipAddress: getClientIp(req),
      metadata: parsed.data,
    });

    res.json(updated);
  }
);

// POST /api/shipments/:id/tracking — 12-stage tracking update with RBAC, user attribution & real-time Socket.io
router.post(
  '/shipments/:id/tracking',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'TRANSPORTER'),
  (req: AuthedRequest, res: Response) => {
    if (!canUserAccessShipment(req.user!, req.params.id)) {
      res.status(403).json({ message: 'Access denied to update this shipment.' });
      return;
    }

    const parsed = trackingEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid tracking event', errors: parsed.error.flatten() });
      return;
    }
    const shipment = db.prepare('SELECT id, vehicleId, driverId FROM shipments WHERE id = ?').get(req.params.id) as
      | { id: string; vehicleId: string | null; driverId: string | null }
      | undefined;
    if (!shipment) {
      res.status(404).json({ message: 'Shipment not found' });
      return;
    }

    const d = parsed.data;
    const eventId = newId();
    const recordedAt = new Date().toISOString();

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO tracking_events (id, shipmentId, status, location, city, country, latitude, longitude, notes, isPublic, recordedById, recordedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        eventId, shipment.id, d.status, d.location, d.city || null, d.country || null,
        d.latitude ?? null, d.longitude ?? null, d.notes || null, d.isPublic ? 1 : 0, req.user!.id, recordedAt
      );

      db.prepare(`
        UPDATE shipments
        SET status = ?,
            actualDelivery = CASE WHEN ? = 'DELIVERED' THEN COALESCE(actualDelivery, ?) ELSE actualDelivery END,
            updatedAt = datetime('now')
        WHERE id = ?
      `).run(d.status, d.status, recordedAt, shipment.id);

      if (d.status === 'DELIVERED') {
        if (shipment.vehicleId) db.prepare(`UPDATE vehicles SET status = 'AVAILABLE' WHERE id = ?`).run(shipment.vehicleId);
        if (shipment.driverId) {
          db.prepare(`UPDATE drivers SET status = 'AVAILABLE', totalTrips = totalTrips + 1 WHERE id = ?`).run(shipment.driverId);
        }
      }
    });
    tx();

    const event = db
      .prepare(`
        SELECT te.*, u.name as recordedByName
        FROM tracking_events te
        LEFT JOIN users u ON u.id = te.recordedById
        WHERE te.id = ?
      `)
      .get(eventId);

    const io = req.app.get('io');
    if (io) {
      io.to(`shipment_${shipment.id}`).emit('tracking_update', event);
    }

    logActivity({
      userId: req.user!.id,
      action: 'TRACKING_UPDATE',
      entity: 'Shipment',
      entityId: shipment.id,
      ipAddress: getClientIp(req),
      metadata: { status: d.status, location: d.location },
    });

    res.status(201).json(event);
  }
);

// POST /api/shipments/:id/documents — Upload Cargo Document or POD with magic-byte validation
router.post(
  '/shipments/:id/documents',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'TRANSPORTER'),
  uploadLimiter,
  uploadDoc.single('file'),
  (req: AuthedRequest, res: Response) => {
    if (!canUserAccessShipment(req.user!, req.params.id)) {
      if (req.file) fs.unlink(req.file.path, () => {});
      res.status(403).json({ message: 'Access denied to upload documents for this shipment.' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ message: 'Please attach a JPEG, PNG, WebP, or PDF file.' });
      return;
    }

    const check = verifyFileMagicBytes(req.file.path);
    if (!check.valid || !check.detectedMime) {
      fs.unlink(req.file.path, () => {});
      res.status(415).json({ message: 'Invalid file signature. Only authentic JPEG, PNG, WebP, or PDF files are accepted.' });
      return;
    }

    const docTypeRaw = String(req.body.docType || 'OTHER').toUpperCase();
    const docType = (DOCUMENT_TYPES as readonly string[]).includes(docTypeRaw) ? docTypeRaw : 'OTHER';
    const title = String(req.body.title || req.file.originalname).trim().slice(0, 180);
    const signedBy = req.body.signedBy ? String(req.body.signedBy).trim().slice(0, 120) : null;
    const receivedAt = req.body.receivedAt ? String(req.body.receivedAt) : docType === 'POD' ? new Date().toISOString() : null;
    const notes = req.body.notes ? String(req.body.notes).trim().slice(0, 500) : null;

    const id = newId();
    db.prepare(`
      INSERT INTO shipment_documents (id, shipmentId, docType, title, fileName, originalName, mimeType, sizeBytes, signedBy, receivedAt, notes, uploadedById)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, req.params.id, docType, title, req.file.filename, req.file.originalname,
      check.detectedMime, req.file.size, signedBy, receivedAt, notes, req.user!.id
    );

    logActivity({
      userId: req.user!.id,
      action: 'DOCUMENT_UPLOADED',
      entity: 'Shipment',
      entityId: req.params.id,
      ipAddress: getClientIp(req),
      metadata: { docId: id, docType, originalName: req.file.originalname },
    });

    res.status(201).json(
      db
        .prepare(`
          SELECT sd.*, u.name as uploadedByName
          FROM shipment_documents sd
          LEFT JOIN users u ON u.id = sd.uploadedById
          WHERE sd.id = ?
        `)
        .get(id)
    );
  }
);

// GET /api/shipments/:id/documents/:docId/file — Secure authenticated document download/preview
router.get('/shipments/:id/documents/:docId/file', authenticate, (req: AuthedRequest, res: Response) => {
  if (!canUserAccessShipment(req.user!, req.params.id)) {
    res.status(403).json({ message: 'Access denied' });
    return;
  }

  const doc = db
    .prepare('SELECT fileName, originalName, mimeType FROM shipment_documents WHERE id = ? AND shipmentId = ?')
    .get(req.params.docId, req.params.id) as { fileName: string; originalName: string; mimeType: string } | undefined;

  if (!doc) {
    res.status(404).json({ message: 'Document not found' });
    return;
  }

  const safeName = path.basename(doc.fileName);
  const fullPath = path.resolve(DOCS_UPLOAD_DIR, safeName);
  const rel = path.relative(DOCS_UPLOAD_DIR, fullPath);
  if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(fullPath)) {
    res.status(404).json({ message: 'Document file missing on disk' });
    return;
  }

  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename="${doc.originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
  res.sendFile(fullPath);
});

router.delete(
  '/shipments/:id/documents/:docId',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const doc = db
      .prepare('SELECT fileName FROM shipment_documents WHERE id = ? AND shipmentId = ?')
      .get(req.params.docId, req.params.id) as { fileName: string } | undefined;
    if (!doc) {
      res.status(404).json({ message: 'Document not found' });
      return;
    }
    const fullPath = path.resolve(DOCS_UPLOAD_DIR, path.basename(doc.fileName));
    if (fs.existsSync(fullPath)) fs.unlink(fullPath, () => {});
    db.prepare('DELETE FROM shipment_documents WHERE id = ?').run(req.params.docId);
    logActivity({ userId: req.user!.id, action: 'DOCUMENT_DELETED', entity: 'Shipment', entityId: req.params.id, ipAddress: getClientIp(req), metadata: { docId: req.params.docId } });
    res.json({ message: 'Document deleted' });
  }
);

export default router;
