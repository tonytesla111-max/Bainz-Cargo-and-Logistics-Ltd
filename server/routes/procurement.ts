import { Router, type Response } from 'express';
import { z } from 'zod';
import { CARGO_SCOPES, VEHICLE_TYPES } from '../config.ts';
import { db, newId } from '../db.ts';
import { authenticate, authorize, type AuthedRequest } from '../middleware/auth.ts';
import {
  generateCode,
  generateShipmentNumber,
  generateTrackingNumber,
  getClientIp,
  logActivity,
} from '../utils/security.ts';

const router = Router();

// ── CUSTOMER FREIGHT QUOTATIONS ──────────────────────────────────────────────
const quotationSchema = z.object({
  customerCompanyId: z.string().min(1),
  routeId: z.string().optional().nullable(),
  originCity: z.string().trim().min(2).max(100),
  originCountry: z.string().trim().default('Uganda'),
  destCity: z.string().trim().min(2).max(100),
  destCountry: z.string().trim().default('Uganda'),
  cargoScope: z.enum(CARGO_SCOPES).default('DOMESTIC'),
  vehicleType: z.enum(VEHICLE_TYPES).default('TRUCK'),
  weightKg: z.coerce.number().positive().optional().nullable(),
  freightAmount: z.coerce.number().min(0),
  customsHandling: z.coerce.number().min(0).default(0),
  otherCharges: z.coerce.number().min(0).default(0),
  vatRate: z.coerce.number().min(0).max(50).default(0),
  currency: z.enum(['UGX', 'USD', 'KES', 'TZS', 'RWF']).default('UGX'),
  validUntil: z.string().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

router.get('/quotations', authenticate, authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'VIEWER'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(`
      SELECT q.*, c.name as customerName, r.name as routeName
      FROM customer_quotations q
      JOIN companies c ON c.id = q.customerCompanyId
      LEFT JOIN routes r ON r.id = q.routeId
      ORDER BY q.createdAt DESC
    `)
    .all();
  res.json({ data: rows });
});

router.post(
  '/quotations',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR'),
  (req: AuthedRequest, res: Response) => {
    const parsed = quotationSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid quotation data', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const subtotal = d.freightAmount + d.customsHandling + d.otherCharges;
    const vatAmount = Math.round((subtotal * d.vatRate) / 100);
    const totalAmount = subtotal + vatAmount;
    const id = newId();
    const quoteNumber = generateCode('BCL-QT');

    db.prepare(`
      INSERT INTO customer_quotations (
        id, quoteNumber, customerCompanyId, routeId, originCity, originCountry, destCity, destCountry,
        cargoScope, vehicleType, weightKg, freightAmount, customsHandling, otherCharges, vatRate,
        vatAmount, totalAmount, currency, status, validUntil, notes, createdById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SENT', ?, ?, ?)
    `).run(
      id, quoteNumber, d.customerCompanyId, d.routeId || null, d.originCity, d.originCountry,
      d.destCity, d.destCountry, d.cargoScope, d.vehicleType, d.weightKg ?? null,
      d.freightAmount, d.customsHandling, d.otherCharges, d.vatRate, vatAmount, totalAmount,
      d.currency, d.validUntil || null, d.notes || null, req.user!.id
    );

    logActivity({ userId: req.user!.id, action: 'CREATE', entity: 'CustomerQuotation', entityId: id, ipAddress: getClientIp(req), metadata: { quoteNumber, totalAmount } });
    res.status(201).json(db.prepare('SELECT * FROM customer_quotations WHERE id = ?').get(id));
  }
);

router.patch(
  '/quotations/:id/status',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = z.object({ status: z.enum(['DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid quotation status' });
      return;
    }
    db.prepare(`UPDATE customer_quotations SET status = ?, updatedAt = datetime('now') WHERE id = ?`).run(
      parsed.data.status,
      req.params.id
    );
    logActivity({ userId: req.user!.id, action: 'STATUS_CHANGE', entity: 'CustomerQuotation', entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
    res.json(db.prepare('SELECT * FROM customer_quotations WHERE id = ?').get(req.params.id));
  }
);

// POST /api/procurement/quotations/:id/convert — Convert accepted quotation into a Shipment
router.post(
  '/quotations/:id/convert',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR'),
  (req: AuthedRequest, res: Response) => {
    const q = db.prepare('SELECT * FROM customer_quotations WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    if (!q) {
      res.status(404).json({ message: 'Quotation not found' });
      return;
    }

    const shipmentId = newId();
    const shipmentNumber = generateShipmentNumber();
    const trackingNumber = generateTrackingNumber();
    const nowIso = new Date().toISOString();

    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO shipments (
          id, shipmentNumber, trackingNumber, shipperCompanyId, customerQuotationId, routeId,
          cargoScope, originCity, originCountry, destCity, destCountry, customsStatus,
          weightKg, weightUnit, freightAmount, currency, loadingDate, status, notes, createdById
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'kg', ?, ?, ?, 'BOOKING_RECEIVED', ?, ?)
      `).run(
        shipmentId, shipmentNumber, trackingNumber, q.customerCompanyId, q.id, q.routeId || null,
        q.cargoScope, q.originCity, q.originCountry, q.destCity, q.destCountry,
        q.cargoScope === 'DOMESTIC' ? 'NOT_REQUIRED' : 'DOCUMENTS_PENDING',
        q.weightKg || null, q.freightAmount, q.currency, nowIso,
        `Converted from customer quotation ${q.quoteNumber}. ${q.notes || ''}`.trim(),
        req.user!.id
      );

      db.prepare(`
        INSERT INTO tracking_events (id, shipmentId, status, location, city, country, notes, isPublic, recordedById, recordedAt)
        VALUES (?, ?, 'BOOKING_RECEIVED', ?, ?, ?, ?, 1, ?, ?)
      `).run(
        newId(), shipmentId, `${q.originCity} Booking Office`, q.originCity, q.originCountry,
        'Booking confirmed from approved freight quotation', req.user!.id, nowIso
      );

      db.prepare(`UPDATE customer_quotations SET status = 'CONVERTED', updatedAt = datetime('now') WHERE id = ?`).run(q.id);
    });
    tx();

    logActivity({ userId: req.user!.id, action: 'CONVERT_TO_SHIPMENT', entity: 'CustomerQuotation', entityId: String(q.id), ipAddress: getClientIp(req), metadata: { shipmentId, trackingNumber } });
    res.status(201).json(db.prepare('SELECT * FROM shipments WHERE id = ?').get(shipmentId));
  }
);

// ── TRANSPORTER RFQs & MULTI-BID QUOTING (Fixed HaulSync single-quote bug!) ──
const rfqSchema = z.object({
  title: z.string().trim().min(3).max(200),
  shipperCompanyId: z.string().min(1),
  originCity: z.string().trim().min(2).max(100),
  originCountry: z.string().trim().default('Uganda'),
  destCity: z.string().trim().min(2).max(100),
  destCountry: z.string().trim().default('Uganda'),
  routeId: z.string().optional().nullable(),
  goodsTypeId: z.string().optional().nullable(),
  weightKg: z.coerce.number().positive().optional().nullable(),
  quantity: z.coerce.number().int().min(1).default(1),
  vehicleType: z.enum(VEHICLE_TYPES).default('TRUCK'),
  loadingDate: z.string().min(4),
  deliveryDate: z.string().optional().nullable(),
  basePrice: z.coerce.number().min(0).optional().nullable(),
  currency: z.enum(['UGX', 'USD', 'KES', 'TZS', 'RWF']).default('UGX'),
  description: z.string().trim().max(1000).optional().nullable(),
  expiresAt: z.string().optional().nullable(),
});

const submitQuoteSchema = z.object({
  transporterId: z.string().optional(), // Admins/Managers may record offline transporter quote on behalf of partner
  amount: z.coerce.number().positive(),
  currency: z.enum(['UGX', 'USD', 'KES', 'TZS', 'RWF']).default('UGX'),
  validUntil: z.string().optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
});

router.get('/rfq', authenticate, (req: AuthedRequest, res: Response) => {
  const { status, search } = req.query as { status?: string; search?: string };
  const conditions: string[] = ['1 = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'TRANSPORTER') {
    // Transporters see OPEN and QUOTED RFQs (fixing HaulSync bug where QUOTED disappeared!)
    conditions.push(`r.status IN ('OPEN', 'QUOTED')`);
  } else if (status) {
    conditions.push('r.status = ?');
    params.push(status);
  }
  if (search) {
    conditions.push('(r.rfqNumber LIKE ? OR r.title LIKE ? OR r.originCity LIKE ? OR r.destCity LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }

  const rows = db
    .prepare(`
      SELECT r.*, c.name as shipperName, g.name as goodsTypeName,
             (SELECT COUNT(*) FROM quotes q WHERE q.rfqId = r.id) as quoteCount,
             (SELECT MIN(q.amount) FROM quotes q WHERE q.rfqId = r.id AND q.status != 'WITHDRAWN') as lowestQuote
      FROM rfqs r
      JOIN companies c ON c.id = r.shipperCompanyId
      LEFT JOIN goods_types g ON g.id = r.goodsTypeId
      WHERE ${conditions.join(' AND ')}
      ORDER BY r.createdAt DESC
    `)
    .all(...params);

  res.json({ data: rows });
});

router.get('/rfq/:id', authenticate, (req: AuthedRequest, res: Response) => {
  const rfq = db
    .prepare(`
      SELECT r.*, c.name as shipperName, g.name as goodsTypeName
      FROM rfqs r
      JOIN companies c ON c.id = r.shipperCompanyId
      LEFT JOIN goods_types g ON g.id = r.goodsTypeId
      WHERE r.id = ?
    `)
    .get(req.params.id) as Record<string, unknown> | undefined;

  if (!rfq) {
    res.status(404).json({ message: 'RFQ not found' });
    return;
  }

  let quotes = db
    .prepare(`
      SELECT q.*, c.name as transporterName, u.name as submittedByName
      FROM quotes q
      JOIN companies c ON c.id = q.transporterId
      LEFT JOIN users u ON u.id = q.submittedById
      WHERE q.rfqId = ?
      ORDER BY q.amount ASC
    `)
    .all(req.params.id) as Array<Record<string, unknown>>;

  // Privacy guard: transporters cannot view competing bids
  if (req.user!.role === 'TRANSPORTER') {
    quotes = quotes.filter((q) => q.transporterId === req.user!.companyId);
  }

  res.json({ ...rfq, quotes });
});

router.post(
  '/rfq',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR'),
  (req: AuthedRequest, res: Response) => {
    const parsed = rfqSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid RFQ details', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const id = newId();
    const rfqNumber = generateCode('BCL-RFQ');
    db.prepare(`
      INSERT INTO rfqs (
        id, rfqNumber, title, shipperCompanyId, originCity, originCountry, destCity, destCountry,
        routeId, goodsTypeId, weightKg, quantity, vehicleType, loadingDate, deliveryDate,
        basePrice, currency, description, status, createdById, expiresAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?, ?)
    `).run(
      id, rfqNumber, d.title, d.shipperCompanyId, d.originCity, d.originCountry, d.destCity,
      d.destCountry, d.routeId || null, d.goodsTypeId || null, d.weightKg ?? null, d.quantity,
      d.vehicleType, d.loadingDate, d.deliveryDate || null, d.basePrice ?? null, d.currency,
      d.description || null, req.user!.id, d.expiresAt || null
    );
    logActivity({ userId: req.user!.id, action: 'CREATE', entity: 'RFQ', entityId: id, ipAddress: getClientIp(req), metadata: { rfqNumber } });
    res.status(201).json(db.prepare('SELECT * FROM rfqs WHERE id = ?').get(id));
  }
);

// POST /api/procurement/rfq/:id/quote — FIXED: accepts quotes while OPEN or QUOTED!
router.post(
  '/rfq/:id/quote',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'TRANSPORTER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = submitQuoteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Valid quote amount is required', errors: parsed.error.flatten() });
      return;
    }
    const rfq = db.prepare('SELECT * FROM rfqs WHERE id = ?').get(req.params.id) as
      | { id: string; status: string }
      | undefined;

    if (!rfq || !['OPEN', 'QUOTED'].includes(rfq.status)) {
      res.status(400).json({ message: 'This RFQ is closed and no longer accepting quotes.' });
      return;
    }

    const transporterId = req.user!.role === 'TRANSPORTER' ? req.user!.companyId : parsed.data.transporterId;
    if (!transporterId) {
      res.status(400).json({ message: 'Please specify a transporter company for this quote.' });
      return;
    }

    const existing = db
      .prepare(`SELECT id FROM quotes WHERE rfqId = ? AND transporterId = ? AND status != 'WITHDRAWN'`)
      .get(rfq.id, transporterId);
    if (existing) {
      res.status(409).json({ message: 'This transporter has already submitted an active quote for this RFQ.' });
      return;
    }

    const id = newId();
    db.prepare(`
      INSERT INTO quotes (id, rfqId, transporterId, submittedById, amount, currency, validUntil, notes, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
    `).run(
      id, rfq.id, transporterId, req.user!.id, parsed.data.amount, parsed.data.currency,
      parsed.data.validUntil || null, parsed.data.notes || null
    );
    db.prepare(`UPDATE rfqs SET status = 'QUOTED', updatedAt = datetime('now') WHERE id = ?`).run(rfq.id);

    logActivity({ userId: req.user!.id, action: 'SUBMIT_QUOTE', entity: 'RFQ', entityId: rfq.id, ipAddress: getClientIp(req), metadata: { quoteId: id, amount: parsed.data.amount } });
    res.status(201).json(db.prepare('SELECT * FROM quotes WHERE id = ?').get(id));
  }
);

// POST /api/procurement/rfq/:id/award/:quoteId — Award quote (optionally auto-create shipment)
router.post(
  '/rfq/:id/award/:quoteId',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const rfq = db.prepare('SELECT * FROM rfqs WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
    const quote = db.prepare('SELECT * FROM quotes WHERE id = ? AND rfqId = ?').get(req.params.quoteId, req.params.id) as
      | Record<string, unknown>
      | undefined;

    if (!rfq || !quote) {
      res.status(404).json({ message: 'RFQ or quote not found' });
      return;
    }

    const createShipment = req.body?.createShipment !== false;

    const tx = db.transaction((): Record<string, unknown> | null => {
      db.prepare(`UPDATE rfqs SET status = 'AWARDED', awardedQuoteId = ?, updatedAt = datetime('now') WHERE id = ?`).run(
        quote.id,
        rfq.id
      );
      db.prepare(`UPDATE quotes SET status = 'ACCEPTED', updatedAt = datetime('now') WHERE id = ?`).run(quote.id);
      db.prepare(`UPDATE quotes SET status = 'REJECTED', updatedAt = datetime('now') WHERE rfqId = ? AND id != ?`).run(
        rfq.id,
        quote.id
      );

      if (createShipment) {
        const shipmentId = newId();
        const shipmentNumber = generateShipmentNumber();
        const trackingNumber = generateTrackingNumber();
        const isCrossBorder =
          String(rfq.originCountry || 'Uganda').toLowerCase() !== String(rfq.destCountry || 'Uganda').toLowerCase();

        db.prepare(`
          INSERT INTO shipments (
            id, shipmentNumber, trackingNumber, shipperCompanyId, quoteId, routeId, goodsTypeId,
            cargoScope, originCity, originCountry, destCity, destCountry, customsStatus,
            weightKg, weightUnit, quantity, freightAmount, currency, loadingDate, expectedDelivery,
            status, notes, createdById
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'kg', ?, ?, ?, ?, ?, 'BOOKING_RECEIVED', ?, ?)
        `).run(
          shipmentId, shipmentNumber, trackingNumber, rfq.shipperCompanyId, quote.id,
          rfq.routeId || null, rfq.goodsTypeId || null, isCrossBorder ? 'CROSS_BORDER' : 'DOMESTIC',
          rfq.originCity, rfq.originCountry, rfq.destCity, rfq.destCountry,
          isCrossBorder ? 'DOCUMENTS_PENDING' : 'NOT_REQUIRED',
          rfq.weightKg || null, rfq.quantity || 1, quote.amount, quote.currency || 'UGX',
          rfq.loadingDate, rfq.deliveryDate || null, `Created from awarded RFQ ${rfq.rfqNumber}`, req.user!.id
        );

        db.prepare(`
          INSERT INTO tracking_events (id, shipmentId, status, location, city, country, notes, isPublic, recordedById)
          VALUES (?, ?, 'BOOKING_RECEIVED', ?, ?, ?, ?, 1, ?)
        `).run(
          newId(), shipmentId, `${rfq.originCity} Dispatch Desk`, rfq.originCity, rfq.originCountry,
          `Transporter quote awarded (${rfq.rfqNumber})`, req.user!.id
        );

        return db.prepare('SELECT * FROM shipments WHERE id = ?').get(shipmentId) as Record<string, unknown>;
      }
      return null;
    });
    const createdShipment = tx();

    logActivity({ userId: req.user!.id, action: 'AWARD_RFQ', entity: 'RFQ', entityId: String(rfq.id), ipAddress: getClientIp(req), metadata: { quoteId: quote.id, shipmentId: createdShipment?.id } });
    res.json({ message: 'Quote awarded successfully', shipment: createdShipment });
  }
);

router.delete(
  '/rfq/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    db.prepare(`UPDATE rfqs SET status = 'CANCELLED', updatedAt = datetime('now') WHERE id = ?`).run(req.params.id);
    logActivity({ userId: req.user!.id, action: 'CANCEL', entity: 'RFQ', entityId: req.params.id, ipAddress: getClientIp(req) });
    res.json({ message: 'RFQ cancelled' });
  }
);

export default router;
