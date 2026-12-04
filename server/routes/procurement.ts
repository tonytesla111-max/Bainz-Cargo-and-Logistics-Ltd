import { Router, type Response } from 'express';
import { z } from 'zod';
import { CARGO_SCOPES, CURRENCIES, SHIPMENT_MODES, VEHICLE_TYPES } from '../config.ts';
import { db, newId } from '../db.ts';
import { mirrorRowToSupabase, mirrorRowsToSupabase } from '../supabase.ts';
import { authenticate, authorize, type AuthedRequest } from '../middleware/auth.ts';
import { dispatchNotification } from '../utils/notifications.ts';
import {
  computeUgxAmount,
  generateCode,
  generateTrackingNumber,
  getClientIp,
  logAudit,
} from '../utils/security.ts';

const router = Router();

// ── CUSTOMER FREIGHT QUOTATIONS (With FX Snapshot & Customer Portal Request Support) ──
const quotationSchema = z.object({
  customerId: z.string().optional(),
  routeId: z.string().optional().nullable(),
  shipmentMode: z.enum(SHIPMENT_MODES).default('ROAD'),
  cargoScope: z.enum(CARGO_SCOPES).default('CROSS_BORDER'),
  originCity: z.string().trim().min(2).max(100),
  originCountry: z.string().trim().min(2).max(80).default('Kenya'),
  originPortAirport: z.string().trim().max(140).optional().nullable(),
  destCity: z.string().trim().min(2).max(100),
  destCountry: z.string().trim().min(2).max(80).default('Uganda'),
  destPortAirport: z.string().trim().max(140).optional().nullable(),
  deliveryAddress: z.string().trim().max(240).optional().nullable(),
  cargoDescription: z.string().trim().min(2).max(400),
  weightKg: z.coerce.number().positive().optional().nullable(),
  volumeCbm: z.coerce.number().positive().optional().nullable(),
  freightAmount: z.coerce.number().min(0).default(0),
  customsHandling: z.coerce.number().min(0).default(0),
  handlingStorage: z.coerce.number().min(0).default(0),
  otherCharges: z.coerce.number().min(0).default(0),
  vatRate: z.coerce.number().min(0).max(50).default(0),
  currency: z.enum(CURRENCIES).default('UGX'),
  exchangeRate: z.coerce.number().positive().default(1),
  validUntil: z.string().optional().nullable(),
  notes: z.string().trim().max(800).optional().nullable(),
});

router.get('/quotations', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CUSTOMER'), (req: AuthedRequest, res: Response) => {
  const conditions = ['1 = 1'];
  const params: unknown[] = [];
  if (req.user!.role === 'CUSTOMER') {
    conditions.push('q.customerId = ?');
    params.push(req.user!.customerId || '');
  }
  const rows = db
    .prepare(
      `SELECT q.*, c.companyName as customerName, c.customerCode, c.contactPerson as customerContact, c.phone as customerPhone, c.email as customerEmail, c.address as customerAddress
       FROM customer_quotations q
       JOIN customers c ON c.id = q.customerId
       WHERE ${conditions.join(' AND ')}
       ORDER BY q.createdAt DESC`
    )
    .all(...params);
  res.json({ data: rows });
});

router.get('/quotations/:id', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CUSTOMER'), (req: AuthedRequest, res: Response) => {
  const row = db
    .prepare(
      `SELECT q.*, c.companyName as customerName, c.customerCode, c.contactPerson as customerContact, c.phone as customerPhone, c.email as customerEmail, c.address as customerAddress, c.tin as customerTin
       FROM customer_quotations q
       JOIN customers c ON c.id = q.customerId
       WHERE q.id = ?`
    )
    .get(req.params.id) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ message: 'Quotation not found' });
    return;
  }
  if (req.user!.role === 'CUSTOMER' && row.customerId !== req.user!.customerId) {
    res.status(403).json({ message: 'Access denied' });
    return;
  }
  res.json(row);
});

router.post('/quotations', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CUSTOMER'), (req: AuthedRequest, res: Response) => {
  const parsed = quotationSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid quotation details', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const isCustomer = req.user!.role === 'CUSTOMER';
  const customerId = isCustomer ? req.user!.customerId : d.customerId;
  if (!customerId) {
    res.status(422).json({ message: 'Customer is required.' });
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

  const subtotal = isCustomer ? 0 : d.freightAmount + d.customsHandling + d.handlingStorage + d.otherCharges;
  const vatAmount = isCustomer ? 0 : Math.round((subtotal * d.vatRate) / 100);
  const totalAmount = subtotal + vatAmount;
  const fx = computeUgxAmount(totalAmount, d.currency, d.exchangeRate);

  const id = newId();
  const quoteNumber = generateCode('BCL-QT');
  const status = isCustomer ? 'REQUESTED' : 'SENT';

  db.prepare(`
    INSERT INTO customer_quotations (
      id, quoteNumber, customerId, routeId, shipmentMode, cargoScope,
      originCity, originCountry, originPortAirport, destCity, destCountry, destPortAirport,
      deliveryAddress, cargoDescription, weightKg, volumeCbm,
      freightAmount, customsHandling, handlingStorage, otherCharges, vatRate, vatAmount, totalAmount,
      currency, exchangeRate, convertedAmountUgx, conversionDate, status, validUntil, notes, requestedById
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, quoteNumber, customerId, d.routeId || null, d.shipmentMode, d.cargoScope,
    d.originCity, d.originCountry, d.originPortAirport || null, d.destCity, d.destCountry, d.destPortAirport || null,
    d.deliveryAddress || null, d.cargoDescription, d.weightKg ?? null, d.volumeCbm ?? null,
    isCustomer ? 0 : d.freightAmount, isCustomer ? 0 : d.customsHandling, isCustomer ? 0 : d.handlingStorage,
    isCustomer ? 0 : d.otherCharges, isCustomer ? 0 : d.vatRate, vatAmount, totalAmount,
    fx.currency, fx.exchangeRate, fx.convertedAmountUgx, fx.conversionDate,
    status, d.validUntil || null, d.notes || null, req.user!.id
  );

  dispatchNotification({
    eventType: 'QUOTATION_READY',
    title: isCustomer ? `Quotation Requested: ${quoteNumber}` : `Freight Quotation Ready: ${quoteNumber}`,
    message: `${d.originCity} → ${d.destCity} (${d.shipmentMode})`,
    entityType: 'CustomerQuotation',
    entityId: id,
    customerId: isCustomer ? undefined : customerId,
    recipientRoles: isCustomer ? ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'] : undefined,
    requestedExternalChannels: ['EMAIL'],
  });

  const createdQuote = db.prepare('SELECT * FROM customer_quotations WHERE id = ?').get(id) as Record<string, unknown>;
  void mirrorRowToSupabase('customer_quotations', createdQuote);

  logAudit({ userId: req.user!.id, action: 'CREATE_QUOTATION', entity: 'CustomerQuotation', entityId: id, ipAddress: getClientIp(req), metadata: { quoteNumber, status } });
  res.status(201).json(createdQuote);
});

// Price / Update Quotation (Operations/Finance/Management) or Accept (Customer)
router.patch('/quotations/:id', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CUSTOMER'), (req: AuthedRequest, res: Response) => {
  const existing = db.prepare('SELECT * FROM customer_quotations WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!existing) {
    res.status(404).json({ message: 'Quotation not found' });
    return;
  }
  if (req.user!.role === 'CUSTOMER') {
    if (existing.customerId !== req.user!.customerId) {
      res.status(403).json({ message: 'Access denied' });
      return;
    }
    const status = req.body.status === 'ACCEPTED' || req.body.status === 'REJECTED' ? req.body.status : null;
    if (!status) {
      res.status(400).json({ message: 'Customers can only accept or reject a sent quotation.' });
      return;
    }
    if (existing.status !== 'SENT') {
      res.status(422).json({ message: `Only SENT quotations can be accepted or rejected (current status: ${String(existing.status)}).` });
      return;
    }
    if (status === 'ACCEPTED') {
      if (Number(existing.totalAmount || 0) <= 0) {
        res.status(422).json({ message: 'Quotation has not been priced yet and cannot be accepted.' });
        return;
      }
      if (existing.validUntil && String(existing.validUntil).slice(0, 10) < new Date().toISOString().slice(0, 10)) {
        res.status(422).json({ message: 'This quotation has expired. Please request a revised quote.' });
        return;
      }
    }
    db.prepare(`UPDATE customer_quotations SET status = ?, updatedAt = datetime('now') WHERE id = ?`).run(status, req.params.id);
    const updatedCustomerQuote = db.prepare('SELECT * FROM customer_quotations WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    void mirrorRowToSupabase('customer_quotations', updatedCustomerQuote);
    res.json(updatedCustomerQuote);
    return;
  }

  if (existing.status === 'CONVERTED') {
    res.status(409).json({ message: 'Converted quotations are locked; update the converted shipment or invoice instead.' });
    return;
  }

  const parsed = z.object({
    freightAmount: z.coerce.number().min(0).optional(),
    customsHandling: z.coerce.number().min(0).optional(),
    handlingStorage: z.coerce.number().min(0).optional(),
    otherCharges: z.coerce.number().min(0).optional(),
    vatRate: z.coerce.number().min(0).max(50).optional(),
    currency: z.enum(CURRENCIES).optional(),
    exchangeRate: z.coerce.number().positive().optional(),
    status: z.enum(['REQUESTED', 'DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CONVERTED']).optional(),
    validUntil: z.string().optional().nullable(),
    notes: z.string().optional().nullable(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid quotation update' });
    return;
  }
  const d = parsed.data;
  const freight = d.freightAmount ?? Number(existing.freightAmount || 0);
  const customs = d.customsHandling ?? Number(existing.customsHandling || 0);
  const handling = d.handlingStorage ?? Number(existing.handlingStorage || 0);
  const other = d.otherCharges ?? Number(existing.otherCharges || 0);
  const vatRate = d.vatRate ?? Number(existing.vatRate || 0);
  const subtotal = freight + customs + handling + other;
  const vatAmount = Math.round((subtotal * vatRate) / 100);
  const totalAmount = subtotal + vatAmount;
  const fx = computeUgxAmount(totalAmount, d.currency || String(existing.currency || 'UGX'), d.exchangeRate ?? Number(existing.exchangeRate || 1));

  db.prepare(`
    UPDATE customer_quotations
    SET freightAmount = ?, customsHandling = ?, handlingStorage = ?, otherCharges = ?,
        vatRate = ?, vatAmount = ?, totalAmount = ?, currency = ?, exchangeRate = ?,
        convertedAmountUgx = ?, conversionDate = ?, status = ?, validUntil = COALESCE(?, validUntil),
        notes = COALESCE(?, notes), updatedAt = datetime('now')
    WHERE id = ?
  `).run(
    freight, customs, handling, other, vatRate, vatAmount, totalAmount,
    fx.currency, fx.exchangeRate, fx.convertedAmountUgx, fx.conversionDate,
    d.status || String(existing.status), d.validUntil ?? null, d.notes ?? null, req.params.id
  );

  if (d.status === 'SENT') {
    dispatchNotification({
      eventType: 'QUOTATION_READY',
      title: `Quotation Priced & Ready: ${existing.quoteNumber}`,
      message: `Total quoted: ${fx.currency} ${totalAmount.toLocaleString()}.`,
      entityType: 'CustomerQuotation',
      entityId: req.params.id,
      customerId: String(existing.customerId),
      requestedExternalChannels: ['EMAIL'],
    });
  }

  const updatedQuote = db.prepare('SELECT * FROM customer_quotations WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('customer_quotations', updatedQuote);
  res.json(updatedQuote);
});

router.post('/quotations/:id/convert', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'), (req: AuthedRequest, res: Response) => {
  const qt = db.prepare('SELECT * FROM customer_quotations WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!qt) {
    res.status(404).json({ message: 'Quotation not found' });
    return;
  }
  if (qt.status === 'CONVERTED') {
    res.status(409).json({ message: 'This quotation has already been converted into a shipment.' });
    return;
  }
  if (qt.status === 'REJECTED' || qt.status === 'EXPIRED') {
    res.status(422).json({ message: `Cannot convert a ${String(qt.status).toLowerCase()} quotation into a shipment.` });
    return;
  }
  const shipmentId = newId();
  const shipmentNumber = generateCode('SHP');
  const trackingNumber = generateTrackingNumber();
  const extraCharges = Number(qt.customsHandling || 0) + Number(qt.handlingStorage || 0) + Number(qt.otherCharges || 0);

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO shipments (
        id, shipmentNumber, trackingNumber, customerId, customerQuotationId, routeId, shipmentMode, cargoScope,
        cargoDescription, originCountry, originCity, originPortAirport, destCountry, destCity, destPortAirport,
        deliveryAddress, weightKg, volumeCbm, agreedCustomerRevenue, additionalCharges, currency, exchangeRate, convertedRevenueUgx,
        conversionDate, status, notes, createdById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKING_RECEIVED', ?, ?)
    `).run(
      shipmentId, shipmentNumber, trackingNumber, qt.customerId, qt.id, qt.routeId || null,
      qt.shipmentMode || 'ROAD', qt.cargoScope || 'CROSS_BORDER', qt.cargoDescription || 'Quoted Cargo',
      qt.originCountry, qt.originCity, qt.originPortAirport || null, qt.destCountry, qt.destCity,
      qt.destPortAirport || null, qt.deliveryAddress || null, qt.weightKg ?? null, qt.volumeCbm ?? null,
      qt.freightAmount || qt.totalAmount, extraCharges, qt.currency, qt.exchangeRate, qt.convertedAmountUgx, qt.conversionDate,
      `Converted from quotation ${qt.quoteNumber}`, req.user!.id
    );

    db.prepare(`
      INSERT INTO shipment_legs (id, shipmentId, legSequence, transportMode, originLocation, originCountry, destLocation, destCountry, status)
      VALUES (?, ?, 1, ?, ?, ?, ?, ?, 'PLANNED')
    `).run(
      newId(), shipmentId, qt.shipmentMode === 'MULTIMODAL' ? 'ROAD' : qt.shipmentMode,
      qt.originPortAirport || qt.originCity, qt.originCountry, qt.deliveryAddress || qt.destCity, qt.destCountry
    );

    db.prepare(`
      INSERT INTO tracking_events (id, shipmentId, previousStatus, status, location, city, country, notes, isPublic, recordedById)
      VALUES (?, ?, NULL, 'BOOKING_RECEIVED', ?, ?, ?, ?, 1, ?)
    `).run(newId(), shipmentId, `${qt.originCity} Coordination Desk`, qt.originCity, qt.originCountry, `Booked from quotation ${qt.quoteNumber}`, req.user!.id);

    db.prepare(`UPDATE customer_quotations SET status = 'CONVERTED', updatedAt = datetime('now') WHERE id = ?`).run(qt.id);
  });
  tx();

  const createdShipment = db.prepare('SELECT * FROM shipments WHERE id = ?').get(shipmentId) as Record<string, unknown>;
  const createdLegs = db.prepare('SELECT * FROM shipment_legs WHERE shipmentId = ?').all(shipmentId) as Array<Record<string, unknown>>;
  const createdEvents = db.prepare('SELECT * FROM tracking_events WHERE shipmentId = ?').all(shipmentId) as Array<Record<string, unknown>>;
  const convertedQuote = db.prepare('SELECT * FROM customer_quotations WHERE id = ?').get(qt.id) as Record<string, unknown>;
  void mirrorRowToSupabase('shipments', createdShipment);
  void mirrorRowToSupabase('customer_quotations', convertedQuote);
  if (createdLegs.length > 0) void mirrorRowsToSupabase('shipment_legs', createdLegs);
  if (createdEvents.length > 0) void mirrorRowsToSupabase('tracking_events', createdEvents);

  logAudit({ userId: req.user!.id, action: 'CONVERT_QUOTATION', entity: 'Shipment', entityId: shipmentId, ipAddress: getClientIp(req), metadata: { quoteNumber: qt.quoteNumber } });
  res.status(201).json(createdShipment);
});

router.post('/quotations/:id/create-invoice', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'), (req: AuthedRequest, res: Response) => {
  const qt = db.prepare('SELECT * FROM customer_quotations WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!qt) {
    res.status(404).json({ message: 'Quotation not found' });
    return;
  }
  if (qt.status === 'REJECTED' || qt.status === 'EXPIRED') {
    res.status(422).json({ message: `Cannot create an invoice from a ${String(qt.status).toLowerCase()} quotation.` });
    return;
  }

  let existingShipment = db
    .prepare('SELECT id, trackingNumber FROM shipments WHERE customerQuotationId = ? ORDER BY createdAt DESC LIMIT 1')
    .get(req.params.id) as { id: string; trackingNumber: string } | undefined;

  const existingInvoice = existingShipment
    ? (db.prepare(`SELECT id, invoiceNumber FROM customer_invoices WHERE shipmentId = ? AND status != 'CANCELLED' LIMIT 1`).get(existingShipment.id) as
        | { id: string; invoiceNumber: string }
        | undefined)
    : undefined;

  if (existingInvoice) {
    res.status(409).json({ message: `Invoice ${existingInvoice.invoiceNumber} has already been created for this quotation.` });
    return;
  }

  const invoiceId = newId();
  const invoiceNumber = generateCode('INV');
  const invoiceDate = new Date().toISOString().slice(0, 10);
  const dueDate = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const currency = String(qt.currency || 'UGX');
  const exchangeRate = Number(qt.exchangeRate || 1);
  const freight = Number(qt.freightAmount || 0);
  const customsHandling = Number(qt.customsHandling || 0);
  const handlingStorage = Number(qt.handlingStorage || 0);
  const otherCharges = Number(qt.otherCharges || 0);
  const subtotal = freight + customsHandling + handlingStorage + otherCharges;
  const vatRate = Number(qt.vatRate || 0);
  const vatAmount = Number(qt.vatAmount || 0);
  const totalAmount = Number(qt.totalAmount || subtotal + vatAmount);
  if (totalAmount <= 0) {
    res.status(422).json({ message: 'Price this quotation above zero before creating an invoice.' });
    return;
  }
  const fx = computeUgxAmount(totalAmount, currency, exchangeRate);

  const tx = db.transaction(() => {
    if (!existingShipment) {
      const shipmentId = newId();
      const shipmentNumber = generateCode('SHP');
      const trackingNumber = generateTrackingNumber();
      db.prepare(`
        INSERT INTO shipments (
          id, shipmentNumber, trackingNumber, customerId, customerQuotationId, routeId, shipmentMode, cargoScope,
          cargoDescription, originCountry, originCity, originPortAirport, destCountry, destCity, destPortAirport,
          deliveryAddress, weightKg, volumeCbm, agreedCustomerRevenue, additionalCharges, currency, exchangeRate, convertedRevenueUgx,
          conversionDate, status, notes, createdById
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BOOKING_RECEIVED', ?, ?)
      `).run(
        shipmentId, shipmentNumber, trackingNumber, qt.customerId, qt.id, qt.routeId || null,
        qt.shipmentMode || 'ROAD', qt.cargoScope || 'CROSS_BORDER', qt.cargoDescription || 'Quoted Cargo',
        qt.originCountry, qt.originCity, qt.originPortAirport || null, qt.destCountry, qt.destCity,
        qt.destPortAirport || null, qt.deliveryAddress || null, qt.weightKg ?? null, qt.volumeCbm ?? null,
        freight || totalAmount, customsHandling + handlingStorage + otherCharges, currency, exchangeRate, fx.convertedAmountUgx,
        fx.conversionDate, `Booked & invoiced from quotation ${qt.quoteNumber}`, req.user!.id
      );

      db.prepare(`
        INSERT INTO shipment_legs (id, shipmentId, legSequence, transportMode, originLocation, originCountry, destLocation, destCountry, status)
        VALUES (?, ?, 1, ?, ?, ?, ?, ?, 'PLANNED')
      `).run(
        newId(), shipmentId, qt.shipmentMode === 'MULTIMODAL' ? 'ROAD' : qt.shipmentMode,
        qt.originPortAirport || qt.originCity, qt.originCountry, qt.deliveryAddress || qt.destCity, qt.destCountry
      );

      db.prepare(`
        INSERT INTO tracking_events (id, shipmentId, previousStatus, status, location, city, country, notes, isPublic, recordedById)
        VALUES (?, ?, NULL, 'BOOKING_RECEIVED', ?, ?, ?, ?, 1, ?)
      `).run(newId(), shipmentId, `${qt.originCity} Coordination Desk`, qt.originCity, qt.originCountry, `Booked from quotation ${qt.quoteNumber}`, req.user!.id);

      existingShipment = { id: shipmentId, trackingNumber };
    }

    db.prepare(`
      INSERT INTO customer_invoices (
        id, invoiceNumber, shipmentId, customerId, subtotal, vatRate, vatAmount, creditNotesTotal,
        totalAmount, paidAmount, balanceDue, currency, exchangeRate, convertedTotalUgx, conversionDate,
        status, invoiceDate, dueDate, notes, createdById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?, ?, ?, ?, 'ISSUED', ?, ?, ?, ?)
    `).run(
      invoiceId, invoiceNumber, existingShipment.id, qt.customerId, subtotal, vatRate, vatAmount,
      totalAmount, totalAmount, currency, exchangeRate, fx.convertedAmountUgx, fx.conversionDate,
      invoiceDate, dueDate, `Generated from quotation ${qt.quoteNumber}`, req.user!.id
    );

    const insertItem = db.prepare(`
      INSERT INTO customer_invoice_items (id, invoiceId, description, quantity, unitPrice, lineTotal)
      VALUES (?, ?, ?, 1, ?, ?)
    `);
    if (freight > 0) insertItem.run(newId(), invoiceId, `Freight Charge (${qt.originCity} -> ${qt.destCity})`, freight, freight);
    if (customsHandling > 0) insertItem.run(newId(), invoiceId, 'Customs Clearance & Handling', customsHandling, customsHandling);
    if (handlingStorage > 0) insertItem.run(newId(), invoiceId, 'Storage & Terminal Handling', handlingStorage, handlingStorage);
    if (otherCharges > 0) insertItem.run(newId(), invoiceId, 'Additional Logistics Charges', otherCharges, otherCharges);
    if (freight === 0 && customsHandling === 0 && handlingStorage === 0 && otherCharges === 0) {
      insertItem.run(newId(), invoiceId, String(qt.cargoDescription || 'Freight Services'), totalAmount, totalAmount);
    }

    db.prepare(`UPDATE customer_quotations SET status = 'CONVERTED', updatedAt = datetime('now') WHERE id = ?`).run(qt.id);
  });
  tx();

  const createdInvoice = db.prepare('SELECT * FROM customer_invoices WHERE id = ?').get(invoiceId) as Record<string, unknown>;
  void mirrorRowToSupabase('customer_invoices', createdInvoice);
  void mirrorRowToSupabase('customer_quotations', db.prepare('SELECT * FROM customer_quotations WHERE id = ?').get(qt.id) as Record<string, unknown>);
  if (existingShipment) {
    void mirrorRowToSupabase('shipments', db.prepare('SELECT * FROM shipments WHERE id = ?').get(existingShipment.id) as Record<string, unknown>);
  }
  logAudit({ userId: req.user!.id, action: 'CREATE_INVOICE_FROM_QUOTE', entity: 'CustomerInvoice', entityId: invoiceId, ipAddress: getClientIp(req), metadata: { quoteNumber: qt.quoteNumber, invoiceNumber } });
  res.status(201).json({ invoice: createdInvoice, shipmentId: existingShipment?.id || null });
});

// ── OUTSOURCED TRANSPORTER RFQs, INVITATIONS, COMPETING BIDS & MANAGEMENT APPROVAL ──
const createRfqSchema = z.object({
  title: z.string().trim().min(3).max(180),
  shipmentId: z.string().optional().nullable(),
  shipmentLegId: z.string().optional().nullable(),
  customerId: z.string().optional().nullable(),
  originLocation: z.string().trim().min(2).max(160),
  originCountry: z.string().trim().min(2).max(80).default('Kenya'),
  destLocation: z.string().trim().min(2).max(160),
  destCountry: z.string().trim().min(2).max(80).default('Uganda'),
  transportMode: z.enum(['ROAD', 'SEA', 'AIR', 'MULTIMODAL']).default('ROAD'),
  vehicleType: z.enum(VEHICLE_TYPES).default('TRAILER'),
  weightKg: z.coerce.number().positive().optional().nullable(),
  volumeCbm: z.coerce.number().positive().optional().nullable(),
  cargoSummary: z.string().trim().max(500).optional().nullable(),
  pickupDate: z.string().min(4),
  deliveryDeadline: z.string().optional().nullable(),
  targetBudget: z.coerce.number().positive().optional().nullable(),
  currency: z.enum(CURRENCIES).default('UGX'),
  invitedTransporterIds: z.array(z.string()).min(1, 'Select at least one verified transporter to invite.'),
});

router.get('/rfqs', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const conditions = ['1 = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'TRANSPORTER_ADMIN') {
    conditions.push('EXISTS (SELECT 1 FROM rfq_invitations ri WHERE ri.rfqId = r.id AND ri.transporterId = ?)');
    params.push(req.user!.transporterId || '');
  }

  const rfqs = db
    .prepare(
      `SELECT r.*, s.trackingNumber, s.shipmentNumber, c.companyName as customerName,
              u.name as approvedByName
       FROM rfqs r
       LEFT JOIN shipments s ON s.id = r.shipmentId
       LEFT JOIN customers c ON c.id = r.customerId
       LEFT JOIN users u ON u.id = r.approvedById
       WHERE ${conditions.join(' AND ')}
       ORDER BY r.createdAt DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const enriched = rfqs.map((rfq) => {
    const invitations =
      req.user!.role === 'TRANSPORTER_ADMIN'
        ? []
        : db
            .prepare(
              `SELECT ri.*, t.businessName, t.verificationStatus, t.rating, t.completedJobsCount, t.onTimeJobsCount
               FROM rfq_invitations ri
               JOIN transporters t ON t.id = ri.transporterId
               WHERE ri.rfqId = ?`
            )
            .all(rfq.id);

    const bidFilter = req.user!.role === 'TRANSPORTER_ADMIN' ? 'AND b.transporterId = ?' : '';
    const bidParams = req.user!.role === 'TRANSPORTER_ADMIN' ? [rfq.id, req.user!.transporterId] : [rfq.id];

    const bids = db
      .prepare(
        `SELECT b.*, t.businessName as transporterName, t.verificationStatus, t.rating,
                t.completedJobsCount, t.onTimeJobsCount, t.availableRoutes,
                (SELECT COUNT(*) FROM transporter_documents td WHERE td.transporterId = t.id) as docsCount
         FROM transporter_bids b
         JOIN transporters t ON t.id = b.transporterId
         WHERE b.rfqId = ? ${bidFilter}
         ORDER BY b.convertedAmountUgx ASC`
      )
      .all(...bidParams);

    return { ...rfq, invitations, bids };
  });

  res.json({ data: enriched });
});

router.post('/rfqs', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const parsed = createRfqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid RFQ payload', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const uniqueTransporterIds = [...new Set(d.invitedTransporterIds)];

  if (d.shipmentId && !db.prepare('SELECT id FROM shipments WHERE id = ?').get(d.shipmentId)) {
    res.status(422).json({ message: 'Referenced shipment does not exist.' });
    return;
  }
  if (d.shipmentLegId && !db.prepare('SELECT id FROM shipment_legs WHERE id = ?').get(d.shipmentLegId)) {
    res.status(422).json({ message: 'Referenced transport leg does not exist.' });
    return;
  }
  if (d.customerId && !db.prepare('SELECT id FROM customers WHERE id = ?').get(d.customerId)) {
    res.status(422).json({ message: 'Referenced customer does not exist.' });
    return;
  }

  // Enforce Transporter Verification Gate: only active & VERIFIED transporters can be invited to quote!
  const placeholders = uniqueTransporterIds.map(() => '?').join(',');
  const invited = db
    .prepare(`SELECT id, businessName, verificationStatus, isActive FROM transporters WHERE id IN (${placeholders})`)
    .all(...uniqueTransporterIds) as Array<{ id: string; businessName: string; verificationStatus: string; isActive: number }>;

  if (invited.length !== uniqueTransporterIds.length) {
    res.status(404).json({ message: 'One or more selected transporters do not exist.' });
    return;
  }

  const unverified = invited.filter((t) => !t.isActive || t.verificationStatus !== 'VERIFIED');
  if (unverified.length > 0) {
    res.status(403).json({
      message: `Transporter Verification Gate: Cannot invite inactive or unverified transporter(s): ${unverified.map((u) => u.businessName).join(', ')}. Verify their compliance documents first.`,
    });
    return;
  }

  const rfqId = newId();
  const rfqNumber = generateCode('BCL-RFQ');

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO rfqs (
        id, rfqNumber, title, shipmentId, shipmentLegId, customerId, originLocation, originCountry,
        destLocation, destCountry, transportMode, vehicleType, weightKg, volumeCbm, cargoSummary,
        pickupDate, deliveryDeadline, targetBudget, currency, status, createdById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
    `).run(
      rfqId, rfqNumber, d.title, d.shipmentId || null, d.shipmentLegId || null, d.customerId || null,
      d.originLocation, d.originCountry, d.destLocation, d.destCountry, d.transportMode, d.vehicleType,
      d.weightKg ?? null, d.volumeCbm ?? null, d.cargoSummary || null, d.pickupDate,
      d.deliveryDeadline || null, d.targetBudget ?? null, d.currency, req.user!.id
    );

    const invStmt = db.prepare(`INSERT INTO rfq_invitations (id, rfqId, transporterId, status) VALUES (?, ?, ?, 'INVITED')`);
    for (const tid of uniqueTransporterIds) {
      invStmt.run(newId(), rfqId, tid);
    }
  });
  tx();

  for (const tid of uniqueTransporterIds) {
    dispatchNotification({
      eventType: 'TRANSPORTER_RFQ_INVITE',
      title: `Transport RFQ Invitation: ${rfqNumber}`,
      message: `${d.title} (${d.originLocation} → ${d.destLocation}) — submit your quotation.`,
      entityType: 'RFQ',
      entityId: rfqId,
      transporterId: tid,
      requestedExternalChannels: ['EMAIL', 'WHATSAPP'],
    });
  }

  const createdRfq = db.prepare('SELECT * FROM rfqs WHERE id = ?').get(rfqId) as Record<string, unknown>;
  const createdInvitations = db.prepare('SELECT * FROM rfq_invitations WHERE rfqId = ?').all(rfqId) as Array<Record<string, unknown>>;
  void mirrorRowToSupabase('rfqs', createdRfq);
  if (createdInvitations.length > 0) void mirrorRowsToSupabase('rfq_invitations', createdInvitations);

  logAudit({ userId: req.user!.id, action: 'CREATE_RFQ', entity: 'RFQ', entityId: rfqId, ipAddress: getClientIp(req), metadata: { rfqNumber, invitedCount: d.invitedTransporterIds.length } });
  res.status(201).json(createdRfq);
});

// Submit Competing Transporter Bid (Open to both OPEN and QUOTED RFQs — never single-quote lockout!)
router.post('/rfqs/:id/bids', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const rfq = db.prepare('SELECT * FROM rfqs WHERE id = ?').get(req.params.id) as { id: string; status: string; rfqNumber: string } | undefined;
  if (!rfq) {
    res.status(404).json({ message: 'RFQ not found' });
    return;
  }
  if (!['OPEN', 'QUOTED'].includes(rfq.status)) {
    res.status(400).json({ message: `This RFQ is ${rfq.status} and no longer accepting quotations.` });
    return;
  }

  const transporterId = req.user!.role === 'TRANSPORTER_ADMIN' ? req.user!.transporterId : req.body.transporterId;
  if (!transporterId) {
    res.status(422).json({ message: 'Transporter is required.' });
    return;
  }

  const trn = db.prepare('SELECT id, businessName, verificationStatus, isActive FROM transporters WHERE id = ?').get(transporterId) as
    | { id: string; businessName: string; verificationStatus: string; isActive: number }
    | undefined;
  if (!trn || !trn.isActive || trn.verificationStatus !== 'VERIFIED') {
    res.status(403).json({ message: 'Only active VERIFIED transporters may submit quotations.' });
    return;
  }

  if (req.user!.role === 'TRANSPORTER_ADMIN') {
    const invited = db.prepare('SELECT id FROM rfq_invitations WHERE rfqId = ? AND transporterId = ?').get(rfq.id, transporterId);
    if (!invited) {
      res.status(403).json({ message: 'Your company was not invited to quote on this RFQ.' });
      return;
    }
  }

  const parsed = z.object({
    quotedAmount: z.coerce.number().positive(),
    currency: z.enum(CURRENCIES).default('UGX'),
    exchangeRate: z.coerce.number().positive().default(1),
    estimatedTransitDays: z.coerce.number().int().positive().optional().nullable(),
    proposedVehicleType: z.string().trim().max(80).optional().nullable(),
    validUntil: z.string().optional().nullable(),
    notes: z.string().trim().max(500).optional().nullable(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid transporter bid details', errors: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const fx = computeUgxAmount(d.quotedAmount, d.currency, d.exchangeRate);
  const bidId = newId();

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO transporter_bids (
        id, rfqId, transporterId, submittedById, quotedAmount, currency, exchangeRate,
        convertedAmountUgx, conversionDate, estimatedTransitDays, proposedVehicleType, validUntil, notes, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SUBMITTED')
    `).run(
      bidId, rfq.id, transporterId, req.user!.id, d.quotedAmount, fx.currency, fx.exchangeRate,
      fx.convertedAmountUgx, fx.conversionDate, d.estimatedTransitDays ?? null,
      d.proposedVehicleType || null, d.validUntil || null, d.notes || null
    );
    db.prepare(`UPDATE rfqs SET status = 'QUOTED', updatedAt = datetime('now') WHERE id = ? AND status = 'OPEN'`).run(rfq.id);
    db.prepare(`UPDATE rfq_invitations SET status = 'QUOTED' WHERE rfqId = ? AND transporterId = ?`).run(rfq.id, transporterId);
  });
  tx();

  dispatchNotification({
    eventType: 'QUOTATION_READY',
    title: `Transporter Bid Received: ${rfq.rfqNumber}`,
    message: `${trn.businessName} quoted ${fx.currency} ${d.quotedAmount.toLocaleString()}.`,
    entityType: 'RFQ',
    entityId: rfq.id,
    recipientRoles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'],
  });

  const createdBid = db.prepare('SELECT * FROM transporter_bids WHERE id = ?').get(bidId) as Record<string, unknown>;
  const updatedRfq = db.prepare('SELECT * FROM rfqs WHERE id = ?').get(rfq.id) as Record<string, unknown>;
  const updatedInvitations = db.prepare('SELECT * FROM rfq_invitations WHERE rfqId = ? AND transporterId = ?').all(rfq.id, transporterId) as Array<Record<string, unknown>>;
  void mirrorRowToSupabase('rfqs', updatedRfq);
  void mirrorRowToSupabase('transporter_bids', createdBid);
  if (updatedInvitations.length > 0) void mirrorRowsToSupabase('rfq_invitations', updatedInvitations);

  logAudit({ userId: req.user!.id, action: 'SUBMIT_TRANSPORTER_BID', entity: 'TransporterBid', entityId: bidId, ipAddress: getClientIp(req), metadata: { rfqId: rfq.id, amount: d.quotedAmount } });
  res.status(201).json(createdBid);
});

// Operations recommends a bid for Management approval
router.post('/rfqs/:id/recommend/:bidId', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const bid = db.prepare('SELECT id FROM transporter_bids WHERE id = ? AND rfqId = ?').get(req.params.bidId, req.params.id);
  if (!bid) {
    res.status(404).json({ message: 'RFQ or transporter bid not found.' });
    return;
  }
  const rationale = String(req.body?.approvalNotes || '').trim();
  db.prepare(`UPDATE rfqs SET recommendedBidId = ?, approvalNotes = ?, updatedAt = datetime('now') WHERE id = ?`).run(
    req.params.bidId,
    rationale || null,
    req.params.id
  );
  dispatchNotification({
    eventType: 'TRANSPORTER_ASSIGNMENT',
    title: 'Transporter Bid Recommended for Management Approval',
    message: rationale || 'Operations has recommended a winning transporter bid for your approval.',
    entityType: 'RFQ',
    entityId: req.params.id,
    recipientRoles: ['SUPER_ADMIN', 'MANAGEMENT'],
  });
  const recommendedRfq = db.prepare('SELECT * FROM rfqs WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('rfqs', recommendedRfq);
  res.json(recommendedRfq);
});

// MANAGEMENT APPROVAL & AWARD (Strictly MANAGEMENT or SUPER_ADMIN — never auto-selected solely on cheapest price!)
router.post('/rfqs/:id/approve/:bidId', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT'), (req: AuthedRequest, res: Response) => {
  const approvalRationale = String(req.body?.approvalRationale || '').trim();
  if (approvalRationale.length < 5) {
    res.status(422).json({
      message: 'Please enter a brief management approval rationale (e.g., reliability score, insurance validity, route experience, and price balance).',
    });
    return;
  }

  const rfq = db.prepare('SELECT * FROM rfqs WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  const bid = db.prepare('SELECT * FROM transporter_bids WHERE id = ? AND rfqId = ?').get(req.params.bidId, req.params.id) as
    | Record<string, unknown>
    | undefined;

  if (!rfq || !bid) {
    res.status(404).json({ message: 'RFQ or transporter bid not found.' });
    return;
  }

  const trn = db.prepare('SELECT id, businessName, verificationStatus, isActive FROM transporters WHERE id = ?').get(bid.transporterId) as
    | { id: string; businessName: string; verificationStatus: string; isActive: number }
    | undefined;
  if (!trn || !trn.isActive || trn.verificationStatus !== 'VERIFIED') {
    res.status(403).json({ message: 'Transporter Verification Gate: Transporter is no longer active or VERIFIED.' });
    return;
  }

  const assignmentId = newId();
  const assignmentNumber = generateCode('BCL-ASG');
  const nowIso = new Date().toISOString();

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE rfqs
      SET status = 'AWARDED', awardedBidId = ?, approvalNotes = ?, approvedById = ?, approvedAt = ?, updatedAt = datetime('now')
      WHERE id = ?
    `).run(bid.id, approvalRationale, req.user!.id, nowIso, rfq.id);

    db.prepare(`UPDATE transporter_bids SET status = 'AWARDED', updatedAt = datetime('now') WHERE id = ?`).run(bid.id);
    db.prepare(`UPDATE transporter_bids SET status = 'REJECTED', updatedAt = datetime('now') WHERE rfqId = ? AND id != ?`).run(rfq.id, bid.id);

    // Ensure a shipment exists for the assignment
    let targetShipmentId = rfq.shipmentId ? String(rfq.shipmentId) : null;
    let targetLegId = rfq.shipmentLegId ? String(rfq.shipmentLegId) : null;

    if (!targetShipmentId && rfq.customerId) {
      targetShipmentId = newId();
      const trackingNo = generateTrackingNumber();
      db.prepare(`
        INSERT INTO shipments (id, shipmentNumber, trackingNumber, customerId, shipmentMode, cargoScope, cargoDescription, originCity, originCountry, destCity, destCountry, weightKg, status, createdById)
        VALUES (?, ?, ?, ?, ?, 'CROSS_BORDER', ?, ?, ?, ?, ?, ?, 'AWAITING_COLLECTION', ?)
      `).run(
        targetShipmentId, generateCode('SHP'), trackingNo, rfq.customerId, rfq.transportMode || 'ROAD',
        rfq.title, rfq.originLocation, rfq.originCountry, rfq.destLocation, rfq.destCountry, rfq.weightKg ?? null, req.user!.id
      );
      targetLegId = newId();
      db.prepare(`
        INSERT INTO shipment_legs (id, shipmentId, legSequence, transportMode, originLocation, originCountry, destLocation, destCountry, transporterId, agreedCost, currency, exchangeRate, convertedCostUgx, conversionDate, status)
        VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ASSIGNED')
      `).run(
        targetLegId, targetShipmentId, rfq.transportMode === 'MULTIMODAL' ? 'ROAD' : rfq.transportMode,
        rfq.originLocation, rfq.originCountry, rfq.destLocation, rfq.destCountry,
        bid.transporterId, bid.quotedAmount, bid.currency, bid.exchangeRate, bid.convertedAmountUgx, bid.conversionDate
      );
    } else if (targetLegId) {
      db.prepare(`
        UPDATE shipment_legs
        SET transporterId = ?, agreedCost = ?, currency = ?, exchangeRate = ?, convertedCostUgx = ?, conversionDate = ?, status = 'ASSIGNED', updatedAt = datetime('now')
        WHERE id = ?
      `).run(bid.transporterId, bid.quotedAmount, bid.currency, bid.exchangeRate, bid.convertedAmountUgx, bid.conversionDate, targetLegId);
    }

    if (targetShipmentId) {
      db.prepare(`
        INSERT INTO transporter_assignments (
          id, assignmentNumber, shipmentId, shipmentLegId, rfqId, bidId, transporterId,
          agreedAmount, currency, exchangeRate, convertedAmountUgx, conversionDate,
          awardMethod, approvalRationale, approvedById, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPETITIVE_RFQ', ?, ?, 'ASSIGNED')
      `).run(
        assignmentId, assignmentNumber, targetShipmentId, targetLegId, rfq.id, bid.id, bid.transporterId,
        bid.quotedAmount, bid.currency, bid.exchangeRate, bid.convertedAmountUgx, bid.conversionDate,
        approvalRationale, req.user!.id
      );

      db.prepare(`UPDATE shipments SET status = 'AWAITING_COLLECTION', updatedAt = datetime('now') WHERE id = ? AND status = 'BOOKING_RECEIVED'`).run(
        targetShipmentId
      );
    }

    return { assignmentId, targetShipmentId };
  });

  const result = tx();

  dispatchNotification({
    eventType: 'TRANSPORTER_ASSIGNMENT',
    title: `Transport Contract Awarded: ${assignmentNumber}`,
    message: `${trn.businessName} has been awarded ${rfq.rfqNumber}. Please register vehicle and driver for dispatch.`,
    entityType: 'TransporterAssignment',
    entityId: result.assignmentId,
    transporterId: String(bid.transporterId),
    recipientRoles: ['OPERATIONS', 'FINANCE'],
    requestedExternalChannels: ['EMAIL', 'SMS'],
  });

  const awardedRfq = db.prepare('SELECT * FROM rfqs WHERE id = ?').get(rfq.id) as Record<string, unknown>;
  const allBids = db.prepare('SELECT * FROM transporter_bids WHERE rfqId = ?').all(rfq.id) as Array<Record<string, unknown>>;
  const createdAssignment = db.prepare('SELECT * FROM transporter_assignments WHERE id = ?').get(result.assignmentId) as Record<string, unknown> | undefined;
  void mirrorRowToSupabase('rfqs', awardedRfq);
  if (allBids.length > 0) void mirrorRowsToSupabase('transporter_bids', allBids);
  if (result.targetShipmentId) {
    void mirrorRowToSupabase('shipments', db.prepare('SELECT * FROM shipments WHERE id = ?').get(result.targetShipmentId) as Record<string, unknown>);
    const legs = db.prepare('SELECT * FROM shipment_legs WHERE shipmentId = ?').all(result.targetShipmentId) as Array<Record<string, unknown>>;
    if (legs.length > 0) void mirrorRowsToSupabase('shipment_legs', legs);
  }
  if (createdAssignment) void mirrorRowToSupabase('transporter_assignments', createdAssignment);

  logAudit({
    userId: req.user!.id,
    action: 'APPROVE_AND_AWARD_RFQ',
    entity: 'RFQ',
    entityId: String(rfq.id),
    ipAddress: getClientIp(req),
    metadata: { bidId: bid.id, transporterId: bid.transporterId, rationale: approvalRationale },
  });

  res.json({
    message: 'Transporter approved and contract assignment created.',
    assignment: createdAssignment,
  });
});

// ── TRANSPORTER ASSIGNMENTS (Dispatch Vehicle/Driver + Performance Rating) ───
router.get('/assignments', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'TRANSPORTER_ADMIN', 'DRIVER'), (req: AuthedRequest, res: Response) => {
  const conditions = ['1 = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'TRANSPORTER_ADMIN') {
    conditions.push('ta.transporterId = ?');
    params.push(req.user!.transporterId || '');
  } else if (req.user!.role === 'DRIVER') {
    conditions.push('ta.driverId = ?');
    params.push(req.user!.driverId || '');
  }

  const hideMoney = req.user!.role === 'DRIVER';
  const rows = db
    .prepare(
      `SELECT ta.id, ta.assignmentNumber, ta.shipmentId, ta.shipmentLegId, ta.rfqId, ta.transporterId,
              ta.vehicleId, ta.driverId,
              ${hideMoney ? 'NULL as agreedAmount, NULL as convertedAmountUgx,' : 'ta.agreedAmount, ta.convertedAmountUgx,'}
              ta.currency, ta.awardMethod, ta.approvalRationale, ta.status, ta.performanceRating, ta.performanceNotes, ta.assignedAt, ta.completedAt,
              s.trackingNumber, s.shipmentNumber, s.originCity, s.destCity, s.status as shipmentStatus,
              l.originLocation as legOrigin, l.destLocation as legDest, l.status as legStatus,
              t.businessName as transporterName, v.registrationNo as vehicleReg, d.name as driverName, d.phone as driverPhone
       FROM transporter_assignments ta
       JOIN shipments s ON s.id = ta.shipmentId
       JOIN transporters t ON t.id = ta.transporterId
       LEFT JOIN shipment_legs l ON l.id = ta.shipmentLegId
       LEFT JOIN vehicles v ON v.id = ta.vehicleId
       LEFT JOIN drivers d ON d.id = ta.driverId
       WHERE ${conditions.join(' AND ')}
       ORDER BY ta.assignedAt DESC`
    )
    .all(...params);

  res.json({ data: rows });
});

// Manual negotiated transporter assignment (still requires Management/Super Admin + VERIFIED transporter!)
router.post('/assignments/manual', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    shipmentId: z.string().min(1),
    shipmentLegId: z.string().optional().nullable(),
    transporterId: z.string().min(1),
    agreedAmount: z.coerce.number().positive(),
    currency: z.enum(CURRENCIES).default('UGX'),
    exchangeRate: z.coerce.number().positive().default(1),
    approvalRationale: z.string().trim().min(5).max(500),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Valid shipment, transporter, agreed cost, and approval rationale are required.' });
    return;
  }
  const d = parsed.data;
  if (!db.prepare('SELECT id FROM shipments WHERE id = ?').get(d.shipmentId)) {
    res.status(404).json({ message: 'Selected shipment not found.' });
    return;
  }
  if (d.shipmentLegId && !db.prepare('SELECT id FROM shipment_legs WHERE id = ? AND shipmentId = ?').get(d.shipmentLegId, d.shipmentId)) {
    res.status(422).json({ message: 'Selected transport leg does not belong to this shipment.' });
    return;
  }
  const trn = db.prepare('SELECT id, businessName, verificationStatus, isActive FROM transporters WHERE id = ?').get(d.transporterId) as
    | { id: string; businessName: string; verificationStatus: string; isActive: number }
    | undefined;
  if (!trn || !trn.isActive || trn.verificationStatus !== 'VERIFIED') {
    res.status(403).json({ message: 'Transporter Verification Gate: Cannot assign cargo to an inactive or unverified transporter.' });
    return;
  }

  const fx = computeUgxAmount(d.agreedAmount, d.currency, d.exchangeRate);
  const id = newId();
  const assignmentNumber = generateCode('BCL-ASG');

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO transporter_assignments (
        id, assignmentNumber, shipmentId, shipmentLegId, transporterId, agreedAmount, currency,
        exchangeRate, convertedAmountUgx, conversionDate, awardMethod, approvalRationale, approvedById, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'MANUAL_NEGOTIATION', ?, ?, 'ASSIGNED')
    `).run(
      id, assignmentNumber, d.shipmentId, d.shipmentLegId || null, d.transporterId,
      d.agreedAmount, fx.currency, fx.exchangeRate, fx.convertedAmountUgx, fx.conversionDate,
      d.approvalRationale, req.user!.id
    );
    if (d.shipmentLegId) {
      db.prepare(`
        UPDATE shipment_legs
        SET transporterId = ?, agreedCost = ?, currency = ?, exchangeRate = ?, convertedCostUgx = ?, conversionDate = ?, status = 'ASSIGNED', updatedAt = datetime('now')
        WHERE id = ?
      `).run(d.transporterId, d.agreedAmount, fx.currency, fx.exchangeRate, fx.convertedAmountUgx, fx.conversionDate, d.shipmentLegId);
    }
  });
  tx();

  dispatchNotification({
    eventType: 'TRANSPORTER_ASSIGNMENT',
    title: `Manual Assignment Issued: ${assignmentNumber}`,
    message: `Assigned to ${trn.businessName}. Register vehicle and driver to dispatch.`,
    entityType: 'TransporterAssignment',
    entityId: id,
    transporterId: d.transporterId,
  });

  const createdAssignment = db.prepare('SELECT * FROM transporter_assignments WHERE id = ?').get(id) as Record<string, unknown>;
  void mirrorRowToSupabase('transporter_assignments', createdAssignment);
  if (d.shipmentLegId) {
    void mirrorRowToSupabase('shipment_legs', db.prepare('SELECT * FROM shipment_legs WHERE id = ?').get(d.shipmentLegId) as Record<string, unknown>);
  }

  logAudit({ userId: req.user!.id, action: 'MANUAL_TRANSPORTER_ASSIGNMENT', entity: 'TransporterAssignment', entityId: id, ipAddress: getClientIp(req), metadata: { rationale: d.approvalRationale } });
  res.status(201).json(createdAssignment);
});

// Assign Transporter's Vehicle & Driver to Awarded Assignment + Leg
router.patch('/assignments/:id/dispatch', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const assignment = db.prepare('SELECT * FROM transporter_assignments WHERE id = ?').get(req.params.id) as
    | { id: string; transporterId: string; shipmentId: string; shipmentLegId: string | null; assignmentNumber: string }
    | undefined;
  if (!assignment) {
    res.status(404).json({ message: 'Assignment not found' });
    return;
  }
  if (req.user!.role === 'TRANSPORTER_ADMIN' && req.user!.transporterId !== assignment.transporterId) {
    res.status(403).json({ message: 'You may only dispatch vehicles and drivers for your own assignments.' });
    return;
  }

  const parsed = z.object({
    vehicleId: z.string().min(1),
    driverId: z.string().min(1),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Both vehicle and driver are required.' });
    return;
  }

  const veh = db.prepare('SELECT id, transporterId, registrationNo, isActive, status FROM vehicles WHERE id = ?').get(parsed.data.vehicleId) as
    | { id: string; transporterId: string; registrationNo: string; isActive: number; status: string }
    | undefined;
  const drv = db.prepare('SELECT id, transporterId, name, isActive, status FROM drivers WHERE id = ?').get(parsed.data.driverId) as
    | { id: string; transporterId: string; name: string; isActive: number; status: string }
    | undefined;

  if (!veh || veh.transporterId !== assignment.transporterId) {
    res.status(400).json({ message: 'Selected vehicle does not belong to the assigned transporter.' });
    return;
  }
  if (!veh.isActive || veh.status === 'OUT_OF_SERVICE') {
    res.status(422).json({ message: 'Selected vehicle is out of service or inactive.' });
    return;
  }
  if (!drv || drv.transporterId !== assignment.transporterId) {
    res.status(400).json({ message: 'Selected driver is not employed by the assigned transporter.' });
    return;
  }
  if (!drv.isActive || drv.status === 'INACTIVE') {
    res.status(422).json({ message: 'Selected driver is inactive and cannot be dispatched.' });
    return;
  }

  const tx = db.transaction(() => {
    db.prepare(`UPDATE transporter_assignments SET vehicleId = ?, driverId = ?, status = 'IN_PROGRESS', updatedAt = datetime('now') WHERE id = ?`).run(
      veh.id, drv.id, assignment.id
    );
    if (assignment.shipmentLegId) {
      db.prepare(`UPDATE shipment_legs SET vehicleId = ?, driverId = ?, status = 'ASSIGNED', updatedAt = datetime('now') WHERE id = ?`).run(
        veh.id, drv.id, assignment.shipmentLegId
      );
    }
  });
  tx();

  dispatchNotification({
    eventType: 'TRANSPORTER_ASSIGNMENT',
    title: `Trip Assigned: ${assignment.assignmentNumber}`,
    message: `You have been assigned vehicle ${veh.registrationNo}. Open the Driver Portal for collection instructions.`,
    entityType: 'Shipment',
    entityId: assignment.shipmentId,
    driverId: drv.id,
    recipientRoles: ['OPERATIONS'],
  });

  const updatedAssignment = db.prepare('SELECT * FROM transporter_assignments WHERE id = ?').get(assignment.id) as Record<string, unknown>;
  void mirrorRowToSupabase('transporter_assignments', updatedAssignment);
  if (assignment.shipmentLegId) {
    void mirrorRowToSupabase('shipment_legs', db.prepare('SELECT * FROM shipment_legs WHERE id = ?').get(assignment.shipmentLegId) as Record<string, unknown>);
  }

  logAudit({ userId: req.user!.id, action: 'ASSIGN_VEHICLE_DRIVER', entity: 'TransporterAssignment', entityId: assignment.id, ipAddress: getClientIp(req), metadata: { vehicleReg: veh.registrationNo, driverName: drv.name } });
  res.json(updatedAssignment);
});

// Rate Transporter Performance (updates live transporter scorecard)
router.patch('/assignments/:id/rate', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    performanceRating: z.coerce.number().int().min(1).max(5),
    performanceNotes: z.string().trim().max(400).optional().nullable(),
    wasOnTime: z.boolean().default(true),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Provide a rating between 1 and 5.' });
    return;
  }

  const asg = db.prepare('SELECT id, transporterId, performanceRating FROM transporter_assignments WHERE id = ?').get(req.params.id) as
    | { id: string; transporterId: string; performanceRating: number | null }
    | undefined;
  if (!asg) {
    res.status(404).json({ message: 'Assignment not found' });
    return;
  }

  const isFirstRating = asg.performanceRating === null;
  const tx = db.transaction(() => {
    db.prepare(`UPDATE transporter_assignments SET performanceRating = ?, performanceNotes = ?, updatedAt = datetime('now') WHERE id = ?`).run(
      parsed.data.performanceRating, parsed.data.performanceNotes || null, asg.id
    );
    const stats = db
      .prepare('SELECT AVG(performanceRating) as avgR, COUNT(*) as cnt FROM transporter_assignments WHERE transporterId = ? AND performanceRating IS NOT NULL')
      .get(asg.transporterId) as { avgR: number; cnt: number };

    db.prepare(`
      UPDATE transporters
      SET rating = ?, completedJobsCount = MAX(completedJobsCount, ?), onTimeJobsCount = onTimeJobsCount + ?, updatedAt = datetime('now')
      WHERE id = ?
    `).run(Number((stats.avgR || 0).toFixed(2)), stats.cnt, isFirstRating && parsed.data.wasOnTime ? 1 : 0, asg.transporterId);
  });
  tx();

  const ratedAssignment = db.prepare('SELECT * FROM transporter_assignments WHERE id = ?').get(asg.id) as Record<string, unknown>;
  void mirrorRowToSupabase('transporter_assignments', ratedAssignment);
  void mirrorRowToSupabase('transporters', db.prepare('SELECT * FROM transporters WHERE id = ?').get(asg.transporterId) as Record<string, unknown>);
  res.json(ratedAssignment);
});

export default router;
