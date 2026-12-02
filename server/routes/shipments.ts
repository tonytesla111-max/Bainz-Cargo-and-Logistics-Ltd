import { Router, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import type { Server as SocketIOServer } from 'socket.io';
import { z } from 'zod';
import {
  SUPABASE_BUCKETS,
  downloadFromSupabaseBucket,
  mirrorRowToSupabase,
  mirrorRowsToSupabase,
  uploadToSupabaseBucket,
} from '../supabase.ts';
import {
  CARGO_SCOPES,
  CURRENCIES,
  DOCS_UPLOAD_DIR,
  DOCUMENT_TYPES,
  LEG_MODES,
  LEG_STATUSES,
  SHIPMENT_MODES,
  SHIPMENT_STATUSES,
} from '../config.ts';
import { db, newId } from '../db.ts';
import {
  authenticate,
  authorize,
  canUserAccessLeg,
  canUserAccessShipment,
  publicTrackLimiter,
  uploadLimiter,
  type AuthedRequest,
} from '../middleware/auth.ts';
import { dispatchNotification } from '../utils/notifications.ts';
import {
  computeUgxAmount,
  deriveOverallShipmentStatus,
  generateCode,
  generateTrackingNumber,
  getClientIp,
  logAudit,
  verifyFileMagicBytes,
} from '../utils/security.ts';

let ioRef: SocketIOServer | null = null;
export function bindShipmentsSocket(io: SocketIOServer): void {
  ioRef = io;
}

const router = Router();

const docStorage = multer.diskStorage({
  destination: DOCS_UPLOAD_DIR,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    cb(null, `doc-${newId()}${ext}`);
  },
});
const uploadDoc = multer({ storage: docStorage, limits: { fileSize: 15 * 1024 * 1024, files: 1 } });

// ── PUBLIC CUSTOMER TRACKING PORTAL (Unauthenticated, Strict PII/Commercial Redaction) ──
router.get('/public/track/:trackingNumber', publicTrackLimiter, (req: Request, res: Response) => {
  const code = String(req.params.trackingNumber || '').trim().toUpperCase();
  if (code.length < 5 || code.length > 40) {
    res.status(400).json({ message: 'Please enter a valid tracking number.' });
    return;
  }

  const shipment = db
    .prepare(
      `SELECT s.id, s.trackingNumber, s.shipmentMode, s.cargoScope,
              s.originCity, s.originCountry, s.originPortAirport, s.transitCountries, s.borderPost,
              s.destCity, s.destCountry, s.destPortAirport, s.customsClearanceLocation,
              s.status, s.bookingDate, s.deliveryDeadline, s.actualDelivery,
              s.weightKg, s.weightUnit, s.volumeCbm, s.packageCount, s.updatedAt,
              g.name as cargoCategory
       FROM shipments s
       LEFT JOIN goods_types g ON g.id = s.goodsTypeId
       WHERE UPPER(s.trackingNumber) = ?`
    )
    .get(code) as Record<string, unknown> | undefined;

  if (!shipment) {
    res.status(404).json({ message: 'No shipment found for that tracking number. Please check and try again.' });
    return;
  }

  const legs = db
    .prepare(
      `SELECT legSequence, transportMode, originLocation, originCountry, destLocation, destCountry,
              plannedDeparture, actualDeparture, estimatedArrival, actualArrival, status
       FROM shipment_legs WHERE shipmentId = ? ORDER BY legSequence ASC`
    )
    .all(shipment.id);

  const customs = db
    .prepare(
      `SELECT clearanceLocation, borderPostOrPort, status, submittedAt, clearedAt
       FROM customs_cases WHERE shipmentId = ? ORDER BY createdAt DESC`
    )
    .all(shipment.id);

  const timeline = db
    .prepare(
      `SELECT id, status, location, city, country, latitude, longitude, isIncident, notes, recordedAt
       FROM tracking_events
       WHERE shipmentId = ? AND isPublic = 1
       ORDER BY recordedAt DESC`
    )
    .all(shipment.id);

  const branding = db
    .prepare('SELECT companyName, logoUrl, phone, email, website, timezone FROM company_settings WHERE id = ?')
    .get('default');

  const { id: _hiddenId, ...publicShipment } = shipment;
  res.json({ branding, shipment: publicShipment, legs, customs, timeline });
});

// ── DRIVER PORTAL DEDICATED TRIPS LIST ───────────────────────────────────────
router.get('/driver/my-trips', authenticate, authorize('DRIVER', 'SUPER_ADMIN', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const driverId = req.user!.role === 'DRIVER' ? req.user!.driverId : String(req.query.driverId || '');
  if (!driverId) {
    res.json({ data: [] });
    return;
  }

  const rows = db
    .prepare(
      `SELECT l.id as legId, l.shipmentId, l.legSequence, l.transportMode, l.originLocation, l.originCountry,
              l.destLocation, l.destCountry, l.plannedDeparture, l.actualDeparture, l.estimatedArrival,
              l.actualArrival, l.status as legStatus, l.gpsSharingConsent, l.instructions, l.requiredDocuments,
              s.trackingNumber, s.shipmentNumber, s.cargoDescription, s.weightKg, s.weightUnit, s.packageCount,
              s.deliveryAddress, s.consigneeName, s.consigneePhone, s.borderPost, s.status as shipmentStatus,
              v.registrationNo as vehicleReg, v.type as vehicleType,
              t.businessName as transporterName,
              (SELECT COUNT(*) FROM delivery_confirmations dc WHERE dc.shipmentLegId = l.id) as hasDeliveryConfirmation
       FROM shipment_legs l
       JOIN shipments s ON s.id = l.shipmentId
       LEFT JOIN vehicles v ON v.id = l.vehicleId
       LEFT JOIN transporters t ON t.id = l.transporterId
       WHERE l.driverId = ?
       ORDER BY CASE l.status WHEN 'IN_TRANSIT' THEN 0 WHEN 'COLLECTED' THEN 1 WHEN 'ASSIGNED' THEN 2 WHEN 'DELAYED' THEN 3 ELSE 4 END, l.plannedDeparture ASC`
    )
    .all(driverId);

  res.json({ data: rows });
});

// ── AUTHENTICATED SHIPMENTS LIST (8-Role Scoped) ─────────────────────────────
router.get('/shipments', authenticate, (req: AuthedRequest, res: Response) => {
  const { status, mode, scope, search } = req.query as {
    status?: string;
    mode?: string;
    scope?: string;
    search?: string;
  };
  const conditions = ['1 = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'CUSTOMER') {
    conditions.push('s.customerId = ?');
    params.push(req.user!.customerId || '');
  } else if (req.user!.role === 'TRANSPORTER_ADMIN') {
    conditions.push(
      '(EXISTS (SELECT 1 FROM shipment_legs l WHERE l.shipmentId = s.id AND l.transporterId = ?) OR EXISTS (SELECT 1 FROM transporter_assignments ta WHERE ta.shipmentId = s.id AND ta.transporterId = ?))'
    );
    params.push(req.user!.transporterId || '', req.user!.transporterId || '');
  } else if (req.user!.role === 'DRIVER') {
    conditions.push('EXISTS (SELECT 1 FROM shipment_legs l WHERE l.shipmentId = s.id AND l.driverId = ?)');
    params.push(req.user!.driverId || '');
  } else if (req.user!.role === 'CLEARING_AGENT') {
    conditions.push('EXISTS (SELECT 1 FROM customs_cases cc WHERE cc.shipmentId = s.id AND cc.clearingAgentId = ?)');
    params.push(req.user!.clearingAgentId || '');
  }

  if (status) {
    conditions.push('s.status = ?');
    params.push(status);
  }
  if (mode) {
    conditions.push('s.shipmentMode = ?');
    params.push(mode);
  }
  if (scope) {
    conditions.push('s.cargoScope = ?');
    params.push(scope);
  }
  if (search) {
    conditions.push('(s.trackingNumber LIKE ? OR s.shipmentNumber LIKE ? OR s.originCity LIKE ? OR s.destCity LIKE ? OR c.companyName LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }

  const hideFinancials = ['DRIVER', 'CLEARING_AGENT', 'TRANSPORTER_ADMIN'].includes(req.user!.role);

  const rows = db
    .prepare(
      `SELECT s.id, s.shipmentNumber, s.trackingNumber, s.customerId, c.companyName as customerName,
              s.shipmentMode, s.cargoScope, s.cargoDescription,
              s.originCity, s.originCountry, s.originPortAirport, s.destCity, s.destCountry, s.destPortAirport,
              s.deliveryAddress, s.borderPost, s.customsClearanceLocation, s.waybillOrBlNo,
              s.weightKg, s.weightUnit, s.volumeCbm, s.packageCount,
              ${hideFinancials ? 'NULL as agreedCustomerRevenue, NULL as convertedRevenueUgx,' : 's.agreedCustomerRevenue, s.convertedRevenueUgx,'}
              s.currency, s.bookingDate, s.deliveryDeadline, s.actualDelivery, s.status, s.createdAt,
              (SELECT COUNT(*) FROM shipment_legs l WHERE l.shipmentId = s.id) as legCount,
              (SELECT COUNT(*) FROM shipment_legs l WHERE l.shipmentId = s.id AND l.status = 'COMPLETED') as completedLegsCount,
              (SELECT cc.status FROM customs_cases cc WHERE cc.shipmentId = s.id ORDER BY cc.createdAt DESC LIMIT 1) as customsStatus
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       WHERE ${conditions.join(' AND ')}
       ORDER BY s.createdAt DESC`
    )
    .all(...params);

  res.json({ data: rows, total: rows.length });
});

// ── CREATE MULTI-LEG SHIPMENT / CARGO BOOKING ────────────────────────────────
const createShipmentSchema = z.object({
  customerId: z.string().optional(),
  routeId: z.string().optional().nullable(),
  goodsTypeId: z.string().optional().nullable(),
  shipmentMode: z.enum(SHIPMENT_MODES).default('ROAD'),
  cargoScope: z.enum(CARGO_SCOPES).default('CROSS_BORDER'),
  cargoDescription: z.string().trim().min(2).max(400),
  originCountry: z.string().trim().min(2).max(80).default('Kenya'),
  originCity: z.string().trim().min(2).max(100),
  originPortAirport: z.string().trim().max(140).optional().nullable(),
  transitCountries: z.string().trim().max(180).optional().nullable(),
  borderPost: z.string().trim().max(140).optional().nullable(),
  destCountry: z.string().trim().min(2).max(80).default('Uganda'),
  destCity: z.string().trim().min(2).max(100),
  destPortAirport: z.string().trim().max(140).optional().nullable(),
  deliveryAddress: z.string().trim().max(240).optional().nullable(),
  customsClearanceLocation: z.string().trim().max(140).optional().nullable(),
  consigneeName: z.string().trim().max(120).optional().nullable(),
  consigneePhone: z.string().trim().max(40).optional().nullable(),
  waybillOrBlNo: z.string().trim().max(80).optional().nullable(),
  weightKg: z.coerce.number().positive().optional().nullable(),
  weightUnit: z.enum(['kg', 'tonnes']).default('kg'),
  volumeCbm: z.coerce.number().positive().optional().nullable(),
  packageCount: z.coerce.number().int().positive().default(1),
  agreedCustomerRevenue: z.coerce.number().min(0).default(0),
  currency: z.enum(CURRENCIES).default('UGX'),
  exchangeRate: z.coerce.number().positive().default(1),
  deliveryDeadline: z.string().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(2),
        hsCode: z.string().optional().nullable(),
        quantity: z.coerce.number().int().positive().default(1),
        packageType: z.string().optional().nullable(),
        weightKg: z.coerce.number().optional().nullable(),
        volumeCbm: z.coerce.number().optional().nullable(),
        declaredValue: z.coerce.number().optional().nullable(),
        currency: z.string().default('USD'),
      })
    )
    .optional(),
  legs: z
    .array(
      z.object({
        transportMode: z.enum(LEG_MODES).default('ROAD'),
        originLocation: z.string().trim().min(2),
        originCountry: z.string().trim().min(2).default('Uganda'),
        destLocation: z.string().trim().min(2),
        destCountry: z.string().trim().min(2).default('Uganda'),
        externalCarrierName: z.string().optional().nullable(),
        plannedDeparture: z.string().optional().nullable(),
        estimatedArrival: z.string().optional().nullable(),
        requiredDocuments: z.string().optional().nullable(),
        instructions: z.string().optional().nullable(),
      })
    )
    .optional(),
});

router.post(
  '/shipments',
  authenticate,
  authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'CUSTOMER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = createShipmentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid cargo booking payload', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const customerId = req.user!.role === 'CUSTOMER' ? req.user!.customerId : d.customerId;
    if (!customerId) {
      res.status(422).json({ message: 'A customer must be selected for this booking.' });
      return;
    }
    if (!db.prepare('SELECT id FROM customers WHERE id = ?').get(customerId)) {
      res.status(404).json({ message: 'Selected customer does not exist.' });
      return;
    }
    if (d.routeId && !db.prepare('SELECT id FROM routes WHERE id = ?').get(d.routeId)) {
      res.status(422).json({ message: 'Selected route does not exist.' });
      return;
    }
    if (d.goodsTypeId && !db.prepare('SELECT id FROM goods_types WHERE id = ?').get(d.goodsTypeId)) {
      res.status(422).json({ message: 'Selected goods category does not exist.' });
      return;
    }

    const shipmentId = newId();
    const shipmentNumber = generateCode('SHP');
    const trackingNumber = generateTrackingNumber();
    const revenue = req.user!.role === 'CUSTOMER' ? 0 : d.agreedCustomerRevenue;
    const fx = computeUgxAmount(revenue, d.currency, d.exchangeRate);

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO shipments (
          id, shipmentNumber, trackingNumber, customerId, routeId, goodsTypeId, shipmentMode, cargoScope,
          cargoDescription, originCountry, originCity, originPortAirport, transitCountries, borderPost,
          destCountry, destCity, destPortAirport, deliveryAddress, customsClearanceLocation,
          consigneeName, consigneePhone, waybillOrBlNo, weightKg, weightUnit, volumeCbm, packageCount,
          agreedCustomerRevenue, currency, exchangeRate, convertedRevenueUgx, conversionDate,
          deliveryDeadline, status, operationsOfficerId, notes, createdById
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKING_RECEIVED', ?, ?, ?)
      `).run(
        shipmentId, shipmentNumber, trackingNumber, customerId, d.routeId || null, d.goodsTypeId || null,
        d.shipmentMode, d.cargoScope, d.cargoDescription, d.originCountry, d.originCity,
        d.originPortAirport || null, d.transitCountries || null, d.borderPost || null,
        d.destCountry, d.destCity, d.destPortAirport || null, d.deliveryAddress || null,
        d.customsClearanceLocation || null, d.consigneeName || null, d.consigneePhone || null,
        d.waybillOrBlNo || null, d.weightKg ?? null, d.weightUnit, d.volumeCbm ?? null, d.packageCount,
        revenue, fx.currency, fx.exchangeRate, fx.convertedAmountUgx, fx.conversionDate,
        d.deliveryDeadline || null, req.user!.role === 'OPERATIONS' ? req.user!.id : null,
        d.notes || null, req.user!.id
      );

      // Insert Cargo Items (default 1 item from cargoDescription if none provided)
      const items = d.items && d.items.length > 0 ? d.items : [{
        description: d.cargoDescription,
        quantity: d.packageCount,
        weightKg: d.weightKg,
        volumeCbm: d.volumeCbm,
        currency: d.currency,
      }];
      const insertItem = db.prepare(`
        INSERT INTO shipment_items (id, shipmentId, description, hsCode, quantity, packageType, weightKg, volumeCbm, declaredValue, currency)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const it of items) {
        insertItem.run(
          newId(), shipmentId, it.description, it.hsCode || null, it.quantity || 1,
          it.packageType || null, it.weightKg ?? null, it.volumeCbm ?? null, it.declaredValue ?? null, it.currency || 'USD'
        );
      }

      // Insert Ordered Multi-Leg Stages (default 1 leg if none provided)
      const legs =
        d.legs && d.legs.length > 0
          ? d.legs
          : [
              {
                transportMode: d.shipmentMode === 'MULTIMODAL' ? 'ROAD' : d.shipmentMode,
                originLocation: d.originPortAirport || d.originCity,
                originCountry: d.originCountry,
                destLocation: d.deliveryAddress || d.destPortAirport || d.destCity,
                destCountry: d.destCountry,
                plannedDeparture: new Date().toISOString().slice(0, 10),
                estimatedArrival: d.deliveryDeadline || null,
              },
            ];

      const insertLeg = db.prepare(`
        INSERT INTO shipment_legs (
          id, shipmentId, legSequence, transportMode, originLocation, originCountry, destLocation, destCountry,
          externalCarrierName, plannedDeparture, estimatedArrival, requiredDocuments, instructions, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PLANNED')
      `);
      legs.forEach((leg, idx) => {
        insertLeg.run(
          newId(), shipmentId, idx + 1, leg.transportMode, leg.originLocation, leg.originCountry,
          leg.destLocation, leg.destCountry, leg.externalCarrierName || null,
          leg.plannedDeparture || null, leg.estimatedArrival || null,
          leg.requiredDocuments || null, leg.instructions || null
        );
      });

      // Auto-create initial Customs Case if Cross-Border or International
      if (d.cargoScope !== 'DOMESTIC') {
        db.prepare(`
          INSERT INTO customs_cases (id, caseNumber, shipmentId, clearanceLocation, borderPostOrPort, status)
          VALUES (?, ?, ?, ?, ?, 'DOCUMENTS_PENDING')
        `).run(
          newId(),
          generateCode('BCL-CUS'),
          shipmentId,
          d.customsClearanceLocation || d.borderPost || d.destPortAirport || d.destCity,
          d.borderPost || d.destPortAirport || null
        );
      }

      // Initial Tracking Milestone
      db.prepare(`
        INSERT INTO tracking_events (id, shipmentId, status, location, city, country, notes, isPublic, recordedById)
        VALUES (?, ?, 'BOOKING_RECEIVED', ?, ?, ?, ?, 1, ?)
      `).run(
        newId(),
        shipmentId,
        d.originPortAirport || `${d.originCity} Coordination Desk`,
        d.originCity,
        d.originCountry,
        `Cargo booking registered (${d.shipmentMode}, ${legs.length} transport leg${legs.length > 1 ? 's' : ''}).`,
        req.user!.id
      );
    });
    tx();

    logAudit({
      userId: req.user!.id,
      action: 'CREATE_SHIPMENT',
      entity: 'Shipment',
      entityId: shipmentId,
      ipAddress: getClientIp(req),
      metadata: { trackingNumber, mode: d.shipmentMode },
    });

    dispatchNotification({
      eventType: 'BOOKING_CONFIRMATION',
      title: `Booking Confirmed: ${trackingNumber}`,
      message: `${d.originCity} → ${d.destCity} (${d.shipmentMode}) registered under tracking number ${trackingNumber}.`,
      entityType: 'Shipment',
      entityId: shipmentId,
      customerId,
      recipientRoles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'],
      requestedExternalChannels: ['EMAIL'],
    });

    void mirrorRowToSupabase('shipments', db.prepare('SELECT * FROM shipments WHERE id = ?').get(shipmentId) as Record<string, unknown>);
    void mirrorRowsToSupabase('shipment_items', db.prepare('SELECT * FROM shipment_items WHERE shipmentId = ?').all(shipmentId) as Array<Record<string, unknown>>);
    void mirrorRowsToSupabase('shipment_legs', db.prepare('SELECT * FROM shipment_legs WHERE shipmentId = ?').all(shipmentId) as Array<Record<string, unknown>>);
    void mirrorRowsToSupabase('customs_cases', db.prepare('SELECT * FROM customs_cases WHERE shipmentId = ?').all(shipmentId) as Array<Record<string, unknown>>);
    void mirrorRowsToSupabase('tracking_events', db.prepare('SELECT * FROM tracking_events WHERE shipmentId = ?').all(shipmentId) as Array<Record<string, unknown>>);

    res.status(201).json(db.prepare('SELECT * FROM shipments WHERE id = ?').get(shipmentId));
  }
);

// ── SHIPMENT DETAIL (Full Multi-Leg, Customs, Docs, GPS, POD & Dual-Ledger Economics) ──
router.get('/shipments/:id', authenticate, (req: AuthedRequest, res: Response) => {
  if (!canUserAccessShipment(req.user!, req.params.id)) {
    res.status(403).json({ message: 'You do not have permission to view this shipment.' });
    return;
  }

  const shipment = db
    .prepare(
      `SELECT s.*, c.companyName as customerName, c.phone as customerPhone, c.email as customerEmail,
              g.name as goodsTypeName, r.name as routeName, u.name as operationsOfficerName
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       LEFT JOIN goods_types g ON g.id = s.goodsTypeId
       LEFT JOIN routes r ON r.id = s.routeId
       LEFT JOIN users u ON u.id = s.operationsOfficerId
       WHERE s.id = ?`
    )
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!shipment) {
    res.status(404).json({ message: 'Shipment not found' });
    return;
  }

  const role = req.user!.role;
  const isInternal = ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'].includes(role);

  const items = db.prepare('SELECT * FROM shipment_items WHERE shipmentId = ? ORDER BY createdAt ASC').all(req.params.id);

  const legs = db
    .prepare(
      `SELECT l.*, t.businessName as transporterName, t.verificationStatus as transporterVerificationStatus,
              v.registrationNo as vehicleReg, v.type as vehicleType,
              d.name as driverName, d.phone as driverPhone
       FROM shipment_legs l
       LEFT JOIN transporters t ON t.id = l.transporterId
       LEFT JOIN vehicles v ON v.id = l.vehicleId
       LEFT JOIN drivers d ON d.id = l.driverId
       WHERE l.shipmentId = ?
       ORDER BY l.legSequence ASC`
    )
    .all(req.params.id);

  const customsCases = db
    .prepare(
      `SELECT cc.*, ca.companyName as clearingAgentName, ca.phone as clearingAgentPhone
       FROM customs_cases cc
       LEFT JOIN clearing_agents ca ON ca.id = cc.clearingAgentId
       WHERE cc.shipmentId = ?
       ORDER BY cc.createdAt DESC`
    )
    .all(req.params.id);

  const docFilter = role === 'CUSTOMER' ? 'AND sd.isCustomerVisible = 1' : '';
  const documents = db
    .prepare(
      `SELECT sd.*, u.name as uploadedByName
       FROM shipment_documents sd
       LEFT JOIN users u ON u.id = sd.uploadedById
       WHERE sd.shipmentId = ? ${docFilter}
       ORDER BY sd.createdAt DESC`
    )
    .all(req.params.id);

  const trackFilter = role === 'CUSTOMER' ? 'AND te.isPublic = 1' : '';
  const trackingEvents = db
    .prepare(
      `SELECT te.*, u.name as recordedByName
       FROM tracking_events te
       LEFT JOIN users u ON u.id = te.recordedById
       WHERE te.shipmentId = ? ${trackFilter}
       ORDER BY te.recordedAt DESC`
    )
    .all(req.params.id);

  const gpsLocations = db
    .prepare(
      `SELECT gl.*, v.registrationNo as vehicleReg, d.name as driverName
       FROM gps_locations gl
       LEFT JOIN vehicles v ON v.id = gl.vehicleId
       LEFT JOIN drivers d ON d.id = gl.driverId
       WHERE gl.shipmentId = ?
       ORDER BY gl.recordedAt DESC LIMIT 50`
    )
    .all(req.params.id);

  const deliveryConfirmations = db
    .prepare(
      `SELECT dc.*, u.name as confirmedByName
       FROM delivery_confirmations dc
       LEFT JOIN users u ON u.id = dc.confirmedById
       WHERE dc.shipmentId = ?
       ORDER BY dc.deliveredAt DESC`
    )
    .all(req.params.id);

  let assignments: unknown[] = [];
  let economics: Record<string, unknown> | null = null;

  if (isInternal) {
    assignments = db
      .prepare(
        `SELECT ta.*, t.businessName as transporterName, v.registrationNo as vehicleReg, d.name as driverName
         FROM transporter_assignments ta
         JOIN transporters t ON t.id = ta.transporterId
         LEFT JOIN vehicles v ON v.id = ta.vehicleId
         LEFT JOIN drivers d ON d.id = ta.driverId
         WHERE ta.shipmentId = ?
         ORDER BY ta.assignedAt DESC`
      )
      .all(req.params.id);

    const billedRow = db
      .prepare(`SELECT COALESCE(SUM(convertedTotalUgx), 0) as billedUgx, COALESCE(SUM(paidAmount * exchangeRate), 0) as receivedUgx FROM customer_invoices WHERE shipmentId = ? AND status != 'CANCELLED'`)
      .get(req.params.id) as { billedUgx: number; receivedUgx: number };

    const trnRow = db
      .prepare(`SELECT COALESCE(SUM(convertedAmountUgx), 0) as accruedUgx, COALESCE(SUM(paidAmount * exchangeRate), 0) as paidUgx FROM transporter_invoices WHERE shipmentId = ? AND status != 'CANCELLED'`)
      .get(req.params.id) as { accruedUgx: number; paidUgx: number };

    const expRow = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN category IN ('CLEARING_AGENT','CUSTOMS_DUTIES') THEN convertedAmountUgx ELSE 0 END), 0) as clearingUgx,
           COALESCE(SUM(CASE WHEN category IN ('HANDLING_STORAGE','PORT_AIRPORT_CHARGES') THEN convertedAmountUgx ELSE 0 END), 0) as handlingUgx,
           COALESCE(SUM(CASE WHEN category NOT IN ('CLEARING_AGENT','CUSTOMS_DUTIES','HANDLING_STORAGE','PORT_AIRPORT_CHARGES') THEN convertedAmountUgx ELSE 0 END), 0) as otherUgx,
           COALESCE(SUM(convertedAmountUgx), 0) as totalExpAccruedUgx,
           COALESCE(SUM(paidAmount * exchangeRate), 0) as totalExpPaidUgx
         FROM shipment_expenses WHERE shipmentId = ?`
      )
      .get(req.params.id) as {
      clearingUgx: number;
      handlingUgx: number;
      otherUgx: number;
      totalExpAccruedUgx: number;
      totalExpPaidUgx: number;
    };

    const revenueUgx = billedRow.billedUgx > 0 ? billedRow.billedUgx : Number(shipment.convertedRevenueUgx || 0);
    const totalAccruedCostsUgx = trnRow.accruedUgx + expRow.totalExpAccruedUgx;
    const totalPaidCostsUgx = trnRow.paidUgx + expRow.totalExpPaidUgx;
    const grossContributionAccruedUgx = revenueUgx - totalAccruedCostsUgx;
    const cashContributionUgx = billedRow.receivedUgx - totalPaidCostsUgx;

    economics = {
      billedRevenueUgx: billedRow.billedUgx,
      agreedRevenueUgx: Number(shipment.convertedRevenueUgx || 0),
      cashReceivedUgx: billedRow.receivedUgx,
      transporterAccruedUgx: trnRow.accruedUgx,
      transporterPaidUgx: trnRow.paidUgx,
      clearingAccruedUgx: expRow.clearingUgx,
      handlingAccruedUgx: expRow.handlingUgx,
      otherExpensesAccruedUgx: expRow.otherUgx,
      totalAccruedCostsUgx,
      totalPaidCostsUgx,
      grossContributionAccruedUgx,
      grossMarginPct: revenueUgx > 0 ? Number(((grossContributionAccruedUgx / revenueUgx) * 100).toFixed(1)) : 0,
      cashContributionUgx,
    };
  }

  // Redact commercial fields for Driver / Clearing Agent / Transporter
  const safeShipment = { ...shipment };
  if (['DRIVER', 'CLEARING_AGENT', 'TRANSPORTER_ADMIN'].includes(role)) {
    delete safeShipment.agreedCustomerRevenue;
    delete safeShipment.convertedRevenueUgx;
  }

  res.json({
    shipment: safeShipment,
    items,
    legs: ['DRIVER', 'CUSTOMER', 'CLEARING_AGENT'].includes(role)
      ? (legs as Array<Record<string, unknown>>).map(({ agreedCost: _a, convertedCostUgx: _c, ...rest }) => rest)
      : legs,
    customsCases,
    documents,
    trackingEvents,
    gpsLocations,
    deliveryConfirmations,
    assignments,
    economics,
  });
});

// ── ADD / UPDATE SHIPMENT LEGS (Multi-Leg Orchestration + Transporter Verification Gate) ──
router.post('/shipments/:id/legs', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    transportMode: z.enum(LEG_MODES).default('ROAD'),
    originLocation: z.string().trim().min(2),
    originCountry: z.string().trim().min(2).default('Uganda'),
    destLocation: z.string().trim().min(2),
    destCountry: z.string().trim().min(2).default('Uganda'),
    transporterId: z.string().optional().nullable(),
    externalCarrierName: z.string().optional().nullable(),
    plannedDeparture: z.string().optional().nullable(),
    estimatedArrival: z.string().optional().nullable(),
    agreedCost: z.coerce.number().min(0).default(0),
    currency: z.enum(CURRENCIES).default('UGX'),
    exchangeRate: z.coerce.number().positive().default(1),
    requiredDocuments: z.string().optional().nullable(),
    instructions: z.string().optional().nullable(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid transport leg details', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (!db.prepare('SELECT id FROM shipments WHERE id = ?').get(req.params.id)) {
    res.status(404).json({ message: 'Shipment not found' });
    return;
  }
  if (d.transporterId) {
    const trn = db.prepare('SELECT verificationStatus, businessName FROM transporters WHERE id = ?').get(d.transporterId) as
      | { verificationStatus: string; businessName: string }
      | undefined;
    if (!trn || trn.verificationStatus !== 'VERIFIED') {
      res.status(403).json({
        message: `Transporter Verification Gate: ${trn?.businessName || 'Selected transporter'} must be VERIFIED before cargo assignment.`,
      });
      return;
    }
  }

  const maxSeq = (db.prepare('SELECT COALESCE(MAX(legSequence), 0) as m FROM shipment_legs WHERE shipmentId = ?').get(req.params.id) as { m: number }).m;
  const id = newId();
  const fx = computeUgxAmount(d.agreedCost, d.currency, d.exchangeRate);

  db.prepare(`
    INSERT INTO shipment_legs (
      id, shipmentId, legSequence, transportMode, originLocation, originCountry, destLocation, destCountry,
      transporterId, externalCarrierName, plannedDeparture, estimatedArrival,
      agreedCost, currency, exchangeRate, convertedCostUgx, conversionDate,
      status, requiredDocuments, instructions
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, req.params.id, maxSeq + 1, d.transportMode, d.originLocation, d.originCountry, d.destLocation, d.destCountry,
    d.transporterId || null, d.externalCarrierName || null, d.plannedDeparture || null, d.estimatedArrival || null,
    d.agreedCost, fx.currency, fx.exchangeRate, fx.convertedAmountUgx, fx.conversionDate,
    d.transporterId ? 'ASSIGNED' : 'PLANNED', d.requiredDocuments || null, d.instructions || null
  );

  void mirrorRowToSupabase('shipment_legs', db.prepare('SELECT * FROM shipment_legs WHERE id = ?').get(id) as Record<string, unknown>);
  logAudit({ userId: req.user!.id, action: 'ADD_SHIPMENT_LEG', entity: 'ShipmentLeg', entityId: id, ipAddress: getClientIp(req) });
  res.status(201).json(db.prepare('SELECT * FROM shipment_legs WHERE id = ?').get(id));
});

router.patch(
  '/shipments/:id/legs/:legId',
  authenticate,
  authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN', 'DRIVER'),
  (req: AuthedRequest, res: Response) => {
    if (!canUserAccessLeg(req.user!, req.params.legId)) {
      res.status(403).json({ message: 'You are not authorized to update this transport leg.' });
      return;
    }

    const parsed = z.object({
      transporterId: z.string().optional().nullable(),
      vehicleId: z.string().optional().nullable(),
      driverId: z.string().optional().nullable(),
      status: z.enum(LEG_STATUSES).optional(),
      actualDeparture: z.string().optional().nullable(),
      actualArrival: z.string().optional().nullable(),
      estimatedArrival: z.string().optional().nullable(),
      gpsSharingConsent: z.boolean().optional(),
      instructions: z.string().optional().nullable(),
    }).safeParse(req.body);

    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid leg update' });
      return;
    }

    const d = parsed.data;
    const existingLeg = db.prepare('SELECT * FROM shipment_legs WHERE id = ? AND shipmentId = ?').get(req.params.legId, req.params.id) as
      | { id: string; transporterId: string | null; originLocation: string; destLocation: string; status: string }
      | undefined;
    if (!existingLeg) {
      res.status(404).json({ message: 'Transport leg not found' });
      return;
    }

    // Verification gate if changing transporter
    if (d.transporterId && ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'].includes(req.user!.role)) {
      const trn = db.prepare('SELECT verificationStatus, businessName FROM transporters WHERE id = ?').get(d.transporterId) as
        | { verificationStatus: string; businessName: string }
        | undefined;
      if (!trn || trn.verificationStatus !== 'VERIFIED') {
        res.status(403).json({ message: `Transporter ${trn?.businessName || ''} is not VERIFIED. Complete compliance verification first.` });
        return;
      }
    }

    const effectiveTransporterId =
      ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'].includes(req.user!.role) && d.transporterId !== undefined
        ? d.transporterId || null
        : existingLeg.transporterId;

    if (d.vehicleId) {
      const veh = db.prepare('SELECT id, transporterId FROM vehicles WHERE id = ?').get(d.vehicleId) as
        | { id: string; transporterId: string }
        | undefined;
      if (!veh) {
        res.status(404).json({ message: 'Selected vehicle not found.' });
        return;
      }
      if (effectiveTransporterId && veh.transporterId !== effectiveTransporterId) {
        res.status(400).json({ message: 'Selected vehicle does not belong to the assigned transporter.' });
        return;
      }
    }

    if (d.driverId) {
      const drv = db.prepare('SELECT id, transporterId FROM drivers WHERE id = ?').get(d.driverId) as
        | { id: string; transporterId: string }
        | undefined;
      if (!drv) {
        res.status(404).json({ message: 'Selected driver not found.' });
        return;
      }
      if (effectiveTransporterId && drv.transporterId !== effectiveTransporterId) {
        res.status(400).json({ message: 'Selected driver is not employed by the assigned transporter.' });
        return;
      }
    }

    // Strict per-role field whitelisting
    const allowedPayload: Record<string, unknown> =
      req.user!.role === 'DRIVER'
        ? {
            status: d.status,
            actualDeparture: d.actualDeparture,
            actualArrival: d.actualArrival,
            gpsSharingConsent: d.gpsSharingConsent,
          }
        : req.user!.role === 'TRANSPORTER_ADMIN'
          ? {
              vehicleId: d.vehicleId,
              driverId: d.driverId,
              status: d.status,
              actualDeparture: d.actualDeparture,
              actualArrival: d.actualArrival,
              gpsSharingConsent: d.gpsSharingConsent,
            }
          : d;

    const entries = Object.entries(allowedPayload).filter(([, v]) => v !== undefined);
    if (entries.length > 0) {
      const sets = entries.map(([k]) => `${k} = ?`).join(', ');
      db.prepare(`UPDATE shipment_legs SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
        ...entries.map(([k, v]) => (k === 'gpsSharingConsent' ? (v ? 1 : 0) : v === '' ? null : v)),
        req.params.legId
      );
    }

    // Auto-derive overall shipment status (never marks delivered until ALL legs are complete!)
    const shipment = db.prepare('SELECT trackingNumber, customerId, manualStatusOverride FROM shipments WHERE id = ?').get(req.params.id) as {
      trackingNumber: string;
      customerId: string;
      manualStatusOverride: number;
    };

    if (d.status && !shipment.manualStatusOverride) {
      const derived = deriveOverallShipmentStatus(req.params.id);
      if (derived) {
        db.prepare(`UPDATE shipments SET status = ?, updatedAt = datetime('now') WHERE id = ?`).run(derived, req.params.id);
      }
    }

    // Log tracking milestone when leg transitions cleanly
    if (d.status && d.status !== existingLeg.status) {
      const mapLegToTrack: Record<string, string> = {
        COLLECTED: 'CARGO_COLLECTED',
        IN_TRANSIT: 'IN_TRANSIT',
        ARRIVED: 'DESTINATION_ARRIVAL',
        COMPLETED: 'DESTINATION_ARRIVAL',
        DELAYED: 'DELAYED',
        EXCEPTION: 'EXCEPTION_REPORTED',
      };
      const trackStatus = mapLegToTrack[d.status];
      if (trackStatus) {
        db.prepare(`
          INSERT INTO tracking_events (id, shipmentId, shipmentLegId, status, location, isIncident, notes, isPublic, recordedById)
          VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
        `).run(
          newId(),
          req.params.id,
          req.params.legId,
          trackStatus,
          d.status === 'COLLECTED' ? existingLeg.originLocation : existingLeg.destLocation,
          d.status === 'DELAYED' || d.status === 'EXCEPTION' ? 1 : 0,
          `Leg (${existingLeg.originLocation} → ${existingLeg.destLocation}) updated to ${d.status.replace(/_/g, ' ')}.`,
          req.user!.id
        );
      }

      if (d.status === 'COLLECTED' || d.status === 'IN_TRANSIT' || d.status === 'DELAYED') {
        dispatchNotification({
          eventType: d.status === 'DELAYED' ? 'SHIPMENT_DELAY' : d.status === 'COLLECTED' ? 'CARGO_COLLECTION' : 'SHIPMENT_DISPATCH',
          title: `Shipment ${shipment.trackingNumber}: ${d.status.replace(/_/g, ' ')}`,
          message: `Transport leg ${existingLeg.originLocation} → ${existingLeg.destLocation} is now ${d.status.replace(/_/g, ' ')}.`,
          entityType: 'Shipment',
          entityId: req.params.id,
          customerId: shipment.customerId,
          recipientRoles: ['OPERATIONS', 'MANAGEMENT'],
        });
      }
    }

    if (ioRef) {
      ioRef.to(`shipment:${req.params.id}`).emit('shipment_updated', { shipmentId: req.params.id, legId: req.params.legId });
    }

    void mirrorRowToSupabase('shipment_legs', db.prepare('SELECT * FROM shipment_legs WHERE id = ?').get(req.params.legId) as Record<string, unknown>);
    void mirrorRowToSupabase('shipments', db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id) as Record<string, unknown>);

    logAudit({ userId: req.user!.id, action: 'UPDATE_SHIPMENT_LEG', entity: 'ShipmentLeg', entityId: req.params.legId, ipAddress: getClientIp(req), metadata: allowedPayload });
    res.json(db.prepare('SELECT * FROM shipment_legs WHERE id = ?').get(req.params.legId));
  }
);

// ── AUDITED MANUAL STATUS OVERRIDE ───────────────────────────────────────────
router.patch('/shipments/:id/status', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    status: z.enum(SHIPMENT_STATUSES),
    reason: z.string().trim().min(3).max(400),
    clearManualOverride: z.boolean().optional(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Status and reason are required for manual override.' });
    return;
  }
  if (!db.prepare('SELECT id FROM shipments WHERE id = ?').get(req.params.id)) {
    res.status(404).json({ message: 'Shipment not found' });
    return;
  }
  db.prepare(`
    UPDATE shipments SET status = ?, manualStatusOverride = ?, updatedAt = datetime('now') WHERE id = ?
  `).run(parsed.data.status, parsed.data.clearManualOverride ? 0 : 1, req.params.id);

  db.prepare(`
    INSERT INTO tracking_events (id, shipmentId, status, location, notes, isPublic, recordedById)
    VALUES (?, ?, ?, 'Bainz Operations Control', ?, 1, ?)
  `).run(newId(), req.params.id, parsed.data.status, `Operations update: ${parsed.data.reason}`, req.user!.id);

  void mirrorRowToSupabase('shipments', db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id) as Record<string, unknown>);
  logAudit({ userId: req.user!.id, action: 'MANUAL_STATUS_OVERRIDE', entity: 'Shipment', entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
  if (ioRef) ioRef.to(`shipment:${req.params.id}`).emit('shipment_updated', { shipmentId: req.params.id });
  res.json(db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id));
});

// ── ADD TRACKING MILESTONE / DELAY / INCIDENT ────────────────────────────────
router.post(
  '/shipments/:id/tracking',
  authenticate,
  authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'CLEARING_AGENT', 'TRANSPORTER_ADMIN', 'DRIVER'),
  (req: AuthedRequest, res: Response) => {
    if (!canUserAccessShipment(req.user!, req.params.id)) {
      res.status(403).json({ message: 'Access denied' });
      return;
    }
    const parsed = z.object({
      shipmentLegId: z.string().optional().nullable(),
      status: z.enum(SHIPMENT_STATUSES),
      location: z.string().trim().min(2).max(160),
      city: z.string().trim().max(100).optional().nullable(),
      country: z.string().trim().max(80).optional().nullable(),
      latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
      longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
      isIncident: z.boolean().default(false),
      notes: z.string().trim().max(600).optional().nullable(),
      isPublic: z.boolean().default(true),
    }).safeParse(req.body);

    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid tracking milestone', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const shp = db.prepare('SELECT trackingNumber, customerId, manualStatusOverride FROM shipments WHERE id = ?').get(req.params.id) as
      | { trackingNumber: string; customerId: string; manualStatusOverride: number }
      | undefined;
    if (!shp) {
      res.status(404).json({ message: 'Shipment not found' });
      return;
    }
    if (d.shipmentLegId && !db.prepare('SELECT id FROM shipment_legs WHERE id = ? AND shipmentId = ?').get(d.shipmentLegId, req.params.id)) {
      res.status(404).json({ message: 'Transport leg not found for this shipment' });
      return;
    }

    const id = newId();
    db.prepare(`
      INSERT INTO tracking_events (id, shipmentId, shipmentLegId, status, location, city, country, latitude, longitude, isIncident, notes, isPublic, recordedById)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, req.params.id, d.shipmentLegId || null, d.status, d.location, d.city || null, d.country || null,
      d.latitude ?? null, d.longitude ?? null, d.isIncident ? 1 : 0, d.notes || null, d.isPublic ? 1 : 0, req.user!.id
    );

    // Prevent single-leg milestone from prematurely marking multi-leg shipment DELIVERED or clobbering manual override
    if (d.status !== 'DELIVERED' && !shp.manualStatusOverride) {
      db.prepare(`UPDATE shipments SET status = ?, updatedAt = datetime('now') WHERE id = ?`).run(d.status, req.params.id);
    }

    if (d.isIncident || d.status === 'DELAYED' || d.status === 'EXCEPTION_REPORTED') {
      dispatchNotification({
        eventType: 'SHIPMENT_DELAY',
        title: `Incident / Delay Reported: ${shp.trackingNumber}`,
        message: `${d.location}: ${d.notes || d.status}`,
        entityType: 'Shipment',
        entityId: req.params.id,
        customerId: shp.customerId,
        recipientRoles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'],
      });
    }

    if (ioRef) ioRef.to(`shipment:${req.params.id}`).emit('shipment_updated', { shipmentId: req.params.id });
    void mirrorRowToSupabase('tracking_events', db.prepare('SELECT * FROM tracking_events WHERE id = ?').get(id) as Record<string, unknown>);
    void mirrorRowToSupabase('shipments', db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id) as Record<string, unknown>);
    logAudit({ userId: req.user!.id, action: 'ADD_TRACKING_EVENT', entity: 'TrackingEvent', entityId: id, ipAddress: getClientIp(req), metadata: { status: d.status, location: d.location } });
    res.status(201).json(db.prepare('SELECT * FROM tracking_events WHERE id = ?').get(id));
  }
);

// ── REAL CONSENT-BASED GPS LOCATION REPORTING (Driver Device Only When Active) ──
router.post(
  '/shipments/:id/gps',
  authenticate,
  authorize('DRIVER', 'SUPER_ADMIN', 'OPERATIONS'),
  (req: AuthedRequest, res: Response) => {
    if (!canUserAccessShipment(req.user!, req.params.id)) {
      res.status(403).json({ message: 'Access denied' });
      return;
    }
    const parsed = z.object({
      shipmentLegId: z.string().min(1),
      latitude: z.coerce.number().min(-90).max(90),
      longitude: z.coerce.number().min(-180).max(180),
      accuracyMeters: z.coerce.number().optional().nullable(),
      speedKmh: z.coerce.number().optional().nullable(),
      heading: z.coerce.number().optional().nullable(),
      consentVerified: z.boolean(),
    }).safeParse(req.body);

    if (!parsed.success || !parsed.data.consentVerified) {
      res.status(400).json({ message: 'Explicit location-sharing consent and valid real GPS coordinates are required.' });
      return;
    }

    const leg = db.prepare('SELECT id, status, vehicleId, driverId FROM shipment_legs WHERE id = ? AND shipmentId = ?').get(
      parsed.data.shipmentLegId,
      req.params.id
    ) as { id: string; status: string; vehicleId: string | null; driverId: string | null } | undefined;

    if (!leg) {
      res.status(404).json({ message: 'Transport leg not found.' });
      return;
    }
    if (!['ASSIGNED', 'COLLECTED', 'IN_TRANSIT', 'DELAYED'].includes(leg.status)) {
      res.status(400).json({ message: 'Location sharing is only permitted while an authorized transport leg is active.' });
      return;
    }

    const id = newId();
    db.prepare(`
      INSERT INTO gps_locations (id, shipmentId, shipmentLegId, vehicleId, driverId, latitude, longitude, accuracyMeters, speedKmh, heading, source, consentVerified)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRIVER_DEVICE', 1)
    `).run(
      id, req.params.id, leg.id, leg.vehicleId, leg.driverId,
      parsed.data.latitude, parsed.data.longitude, parsed.data.accuracyMeters ?? null,
      parsed.data.speedKmh ?? null, parsed.data.heading ?? null
    );
    db.prepare('UPDATE shipment_legs SET gpsSharingConsent = 1 WHERE id = ?').run(leg.id);

    if (ioRef) {
      ioRef.to(`shipment:${req.params.id}`).emit('gps_update', {
        shipmentId: req.params.id,
        shipmentLegId: leg.id,
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
        recordedAt: new Date().toISOString(),
      });
    }

    void mirrorRowToSupabase('gps_locations', db.prepare('SELECT * FROM gps_locations WHERE id = ?').get(id) as Record<string, unknown>);
    res.status(201).json(db.prepare('SELECT * FROM gps_locations WHERE id = ?').get(id));
  }
);

// ── CARGO & CUSTOMS DOCUMENT VAULT ───────────────────────────────────────────
router.post(
  '/shipments/:id/documents',
  authenticate,
  authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT', 'TRANSPORTER_ADMIN', 'DRIVER'),
  uploadLimiter,
  uploadDoc.single('file'),
  async (req: AuthedRequest, res: Response) => {
    if (!canUserAccessShipment(req.user!, req.params.id)) {
      if (req.file) fs.unlink(req.file.path, () => {});
      res.status(403).json({ message: 'Access denied' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ message: 'Please attach a PDF, JPEG, PNG, or WebP file.' });
      return;
    }
    const magic = verifyFileMagicBytes(req.file.path);
    if (!magic.valid) {
      fs.unlink(req.file.path, () => {});
      res.status(415).json({ message: 'Invalid file signature. Only genuine PDF, JPEG, PNG, or WebP files are accepted.' });
      return;
    }
    const parsed = z.object({
      docType: z.enum(DOCUMENT_TYPES),
      title: z.string().trim().min(2).max(160),
      referenceNo: z.string().trim().max(100).optional().nullable(),
      customsCaseId: z.string().optional().nullable(),
      shipmentLegId: z.string().optional().nullable(),
      expiryDate: z.string().optional().nullable(),
      isCustomerVisible: z.union([z.boolean(), z.string()]).optional(),
      notes: z.string().trim().max(400).optional().nullable(),
    }).safeParse(req.body);

    if (!parsed.success) {
      fs.unlink(req.file.path, () => {});
      res.status(422).json({ message: 'Invalid document metadata', errors: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const isVisible = d.isCustomerVisible === false || d.isCustomerVisible === 'false' || d.isCustomerVisible === '0' ? 0 : 1;
    const id = newId();
    const detectedMime = magic.detectedMime || req.file.mimetype;
    const storagePath = `shipments/${req.params.id}/${req.file.filename}`;

    const uploadRes = await uploadToSupabaseBucket({
      bucket: SUPABASE_BUCKETS.shipmentDocuments,
      storagePath,
      localFilePath: req.file.path,
      contentType: detectedMime,
    });

    db.prepare(`
      INSERT INTO shipment_documents (
        id, shipmentId, customsCaseId, shipmentLegId, docType, title, referenceNo,
        fileName, originalName, mimeType, sizeBytes, storageBucket, storagePath, expiryDate, isCustomerVisible, notes, uploadedById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, req.params.id, d.customsCaseId || null, d.shipmentLegId || null, d.docType, d.title,
      d.referenceNo || null, req.file.filename, req.file.originalname, detectedMime,
      req.file.size, SUPABASE_BUCKETS.shipmentDocuments, uploadRes.uploaded ? storagePath : null,
      d.expiryDate || null, isVisible, d.notes || null, req.user!.id
    );

    const savedDoc = db.prepare('SELECT * FROM shipment_documents WHERE id = ?').get(id) as Record<string, unknown>;
    void mirrorRowToSupabase('shipment_documents', savedDoc);
    logAudit({ userId: req.user!.id, action: 'UPLOAD_SHIPMENT_DOC', entity: 'ShipmentDocument', entityId: id, ipAddress: getClientIp(req), metadata: { docType: d.docType, supabaseUploaded: uploadRes.uploaded } });
    res.status(201).json(savedDoc);
  }
);

router.get('/shipments/:id/documents/:docId/file', authenticate, async (req: AuthedRequest, res: Response) => {
  if (!canUserAccessShipment(req.user!, req.params.id)) {
    res.status(403).json({ message: 'Access denied' });
    return;
  }
  const doc = db
    .prepare('SELECT * FROM shipment_documents WHERE id = ? AND shipmentId = ?')
    .get(req.params.docId, req.params.id) as
    | { fileName: string; mimeType: string; originalName: string; isCustomerVisible: number; storageBucket?: string | null; storagePath?: string | null }
    | undefined;
  if (!doc) {
    res.status(404).json({ message: 'Document not found' });
    return;
  }
  if (req.user!.role === 'CUSTOMER' && !doc.isCustomerVisible) {
    res.status(403).json({ message: 'This internal document is not authorized for customer download.' });
    return;
  }
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename="${doc.originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);

  const fullPath = path.resolve(DOCS_UPLOAD_DIR, path.basename(doc.fileName));
  if (fs.existsSync(fullPath)) {
    res.sendFile(fullPath);
    return;
  }
  if (doc.storageBucket && doc.storagePath) {
    const cloudBuf = await downloadFromSupabaseBucket(doc.storageBucket, doc.storagePath);
    if (cloudBuf) {
      res.send(cloudBuf);
      return;
    }
  }
  res.status(404).json({ message: 'Document file missing on disk and cloud storage' });
});

// ── DIGITAL DELIVERY CONFIRMATION (Recipient Name, Signature Pad & POD Photo) ──
router.post(
  '/shipments/:id/deliver',
  authenticate,
  authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN', 'DRIVER'),
  async (req: AuthedRequest, res: Response) => {
    if (!canUserAccessShipment(req.user!, req.params.id)) {
      res.status(403).json({ message: 'Access denied' });
      return;
    }
    const parsed = z.object({
      shipmentLegId: z.string().optional().nullable(),
      recipientName: z.string().trim().min(2).max(120),
      recipientPhone: z.string().trim().max(40).optional().nullable(),
      recipientIdNumber: z.string().trim().max(60).optional().nullable(),
      signatureDataUrl: z.string().max(500000).optional().nullable(),
      photoDocumentId: z.string().optional().nullable(),
      conditionNotes: z.string().trim().max(600).optional().nullable(),
      latitude: z.coerce.number().min(-90).max(90).optional().nullable(),
      longitude: z.coerce.number().min(-180).max(180).optional().nullable(),
      markFinalDelivery: z.boolean().optional(),
    }).safeParse(req.body);

    if (!parsed.success) {
      res.status(422).json({ message: 'Recipient name is required for delivery confirmation.', errors: parsed.error.flatten() });
      return;
    }

    const d = parsed.data;
    const shp = db.prepare('SELECT trackingNumber, customerId FROM shipments WHERE id = ?').get(req.params.id) as
      | { trackingNumber: string; customerId: string }
      | undefined;
    if (!shp) {
      res.status(404).json({ message: 'Shipment not found' });
      return;
    }
    if (d.shipmentLegId && !db.prepare('SELECT id FROM shipment_legs WHERE id = ? AND shipmentId = ?').get(d.shipmentLegId, req.params.id)) {
      res.status(404).json({ message: 'Transport leg not found for this shipment' });
      return;
    }
    let signatureStoragePath: string | null = null;
    const sigMatch = d.signatureDataUrl?.match(/^data:(image\/(?:png|jpeg|webp));base64,([a-z0-9+/=]+)$/i);
    if (d.signatureDataUrl && !sigMatch) {
      res.status(422).json({ message: 'Signature must be a valid PNG, JPEG, or WebP image.' });
      return;
    }

    const id = newId();
    if (sigMatch) {
      const mime = sigMatch[1].toLowerCase();
      const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
      const sigBuf = Buffer.from(sigMatch[2], 'base64');
      const uploadPath = `pod/${req.params.id}/sig-${id}.${ext}`;
      const uploaded = await uploadToSupabaseBucket({
        bucket: SUPABASE_BUCKETS.podDeliveries,
        storagePath: uploadPath,
        fileBuffer: sigBuf,
        contentType: mime,
      });
      if (uploaded.uploaded) {
        signatureStoragePath = uploadPath;
      }
    }

    const nowIso = new Date().toISOString();

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO delivery_confirmations (
          id, shipmentId, shipmentLegId, recipientName, recipientPhone, recipientIdNumber,
          signatureDataUrl, signatureStoragePath, photoDocumentId, conditionNotes, latitude, longitude, confirmedById, deliveredAt
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, req.params.id, d.shipmentLegId || null, d.recipientName, d.recipientPhone || null,
        d.recipientIdNumber || null, d.signatureDataUrl || null, signatureStoragePath, d.photoDocumentId || null,
        d.conditionNotes || null, d.latitude ?? null, d.longitude ?? null, req.user!.id, nowIso
      );

      if (d.shipmentLegId) {
        db.prepare(`
          UPDATE shipment_legs
          SET status = 'COMPLETED', actualArrival = COALESCE(actualArrival, ?), gpsSharingConsent = 0, updatedAt = datetime('now')
          WHERE id = ?
        `).run(nowIso, d.shipmentLegId);

        db.prepare(`
          UPDATE transporter_assignments
          SET status = 'COMPLETED', completedAt = COALESCE(completedAt, ?), updatedAt = datetime('now')
          WHERE shipmentLegId = ? AND status != 'CANCELLED'
        `).run(nowIso, d.shipmentLegId);
      }

      // Only mark overall shipment DELIVERED if ALL legs are completed (or authorized final delivery confirmation)
      const derived = deriveOverallShipmentStatus(req.params.id);
      const shouldDeliver = Boolean(
        derived === 'DELIVERED' || (d.markFinalDelivery && ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'].includes(req.user!.role))
      );

      if (shouldDeliver) {
        db.prepare(`
          UPDATE shipments SET status = 'DELIVERED', actualDelivery = COALESCE(actualDelivery, ?), updatedAt = datetime('now') WHERE id = ?
        `).run(nowIso, req.params.id);
      } else if (derived) {
        db.prepare(`UPDATE shipments SET status = ?, updatedAt = datetime('now') WHERE id = ?`).run(derived, req.params.id);
      }

      db.prepare(`
        INSERT INTO tracking_events (id, shipmentId, shipmentLegId, status, location, latitude, longitude, notes, isPublic, recordedById)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(
        newId(),
        req.params.id,
        d.shipmentLegId || null,
        shouldDeliver ? 'DELIVERED' : 'DESTINATION_ARRIVAL',
        shouldDeliver ? 'Final Delivery Point' : 'Leg Handover Point',
        d.latitude ?? null,
        d.longitude ?? null,
        `Signed & confirmed by ${d.recipientName}.${d.conditionNotes ? ` ${d.conditionNotes}` : ''}`,
        req.user!.id
      );

      return shouldDeliver;
    });

    const isFinalDelivered = tx();

    void mirrorRowToSupabase('delivery_confirmations', db.prepare('SELECT * FROM delivery_confirmations WHERE id = ?').get(id) as Record<string, unknown>);
    void mirrorRowToSupabase('shipments', db.prepare('SELECT * FROM shipments WHERE id = ?').get(req.params.id) as Record<string, unknown>);
    if (d.shipmentLegId) {
      void mirrorRowToSupabase('shipment_legs', db.prepare('SELECT * FROM shipment_legs WHERE id = ?').get(d.shipmentLegId) as Record<string, unknown>);
    }

    dispatchNotification({
      eventType: isFinalDelivered ? 'SUCCESSFUL_DELIVERY' : 'DELIVERY_ARRIVAL',
      title: isFinalDelivered ? `Cargo Delivered: ${shp.trackingNumber}` : `Leg Handover Confirmed: ${shp.trackingNumber}`,
      message: `Received by ${d.recipientName}. Digital POD recorded.`,
      entityType: 'Shipment',
      entityId: req.params.id,
      customerId: shp.customerId,
      recipientRoles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'],
      requestedExternalChannels: ['EMAIL', 'SMS'],
    });

    if (ioRef) ioRef.to(`shipment:${req.params.id}`).emit('shipment_updated', { shipmentId: req.params.id });
    logAudit({ userId: req.user!.id, action: 'DELIVERY_CONFIRMED', entity: 'DeliveryConfirmation', entityId: id, ipAddress: getClientIp(req), metadata: { recipientName: d.recipientName, isFinalDelivered } });
    res.status(201).json({ confirmation: db.prepare('SELECT * FROM delivery_confirmations WHERE id = ?').get(id), isFinalDelivered });
  }
);

export default router;
