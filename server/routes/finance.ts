import { Router, type Response } from 'express';
import { z } from 'zod';
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../config.ts';
import { db, newId } from '../db.ts';
import { authenticate, authorize, type AuthedRequest } from '../middleware/auth.ts';
import { generateNextInvoiceNumber, getClientIp, logActivity } from '../utils/security.ts';

const router = Router();

// ── INVOICES ─────────────────────────────────────────────────────────────────
const createInvoiceSchema = z.object({
  shipmentId: z.string().min(1),
  companyId: z.string().min(1),
  freightAmount: z.coerce.number().min(0),
  otherCharges: z.coerce.number().min(0).default(0),
  vatRate: z.coerce.number().min(0).max(50).default(0),
  currency: z.enum(['UGX', 'USD', 'KES', 'TZS', 'RWF']).default('UGX'),
  invoiceDate: z.string().min(4),
  dueDate: z.string().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

const updateInvoiceSchema = z.object({
  status: z.enum(['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'DISPUTED', 'CANCELLED']).optional(),
  dueDate: z.string().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

router.get('/invoices', authenticate, (req: AuthedRequest, res: Response) => {
  const { status, search } = req.query as { status?: string; search?: string };
  const conditions: string[] = ['1 = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'TRANSPORTER' && req.user!.companyId) {
    conditions.push('i.companyId = ?');
    params.push(req.user!.companyId);
  }
  if (status) {
    conditions.push('i.status = ?');
    params.push(status);
  }
  if (search) {
    conditions.push('(i.invoiceNumber LIKE ? OR s.shipmentNumber LIKE ? OR s.trackingNumber LIKE ? OR c.name LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }

  const rows = db
    .prepare(`
      SELECT i.*,
             s.shipmentNumber, s.trackingNumber, s.originCity, s.originCountry, s.destCity, s.destCountry, s.waybillNo,
             c.name as companyName, c.address as companyAddress, c.phone as companyPhone, c.email as companyEmail, c.tin as companyTin
      FROM invoices i
      JOIN shipments s ON s.id = i.shipmentId
      JOIN companies c ON c.id = i.companyId
      WHERE ${conditions.join(' AND ')}
      ORDER BY i.createdAt DESC
    `)
    .all(...params);

  res.json({ data: rows, total: rows.length });
});

router.post(
  '/invoices',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = createInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid invoice payload', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const subtotal = d.freightAmount + d.otherCharges;
    const vatAmount = Math.round((subtotal * d.vatRate) / 100);
    const totalAmount = subtotal + vatAmount;
    const id = newId();
    const invoiceNumber = generateNextInvoiceNumber();

    db.prepare(`
      INSERT INTO invoices (
        id, invoiceNumber, shipmentId, companyId, freightAmount, otherCharges, vatRate, vatAmount,
        totalAmount, paidAmount, balanceDue, currency, status, invoiceDate, dueDate, notes, createdById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, 'ISSUED', ?, ?, ?, ?)
    `).run(
      id, invoiceNumber, d.shipmentId, d.companyId, d.freightAmount, d.otherCharges, d.vatRate,
      vatAmount, totalAmount, totalAmount, d.currency, d.invoiceDate, d.dueDate || null,
      d.notes || null, req.user!.id
    );

    logActivity({ userId: req.user!.id, action: 'CREATE_INVOICE', entity: 'Invoice', entityId: id, ipAddress: getClientIp(req), metadata: { invoiceNumber, totalAmount } });
    res.status(201).json(db.prepare('SELECT * FROM invoices WHERE id = ?').get(id));
  }
);

router.put(
  '/invoices/:id',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = updateInvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid invoice update' });
      return;
    }
    const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
    if (entries.length > 0) {
      const sets = entries.map(([k]) => `${k} = ?`).join(', ');
      db.prepare(`UPDATE invoices SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
        ...entries.map(([, v]) => (v === '' ? null : v)),
        req.params.id
      );
    }
    logActivity({ userId: req.user!.id, action: 'UPDATE_INVOICE', entity: 'Invoice', entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
    res.json(db.prepare('SELECT * FROM invoices WHERE id = ?').get(req.params.id));
  }
);

// ── PAYMENTS & RECONCILIATION (Cash, Bank, MTN Mobile Money, Airtel Money) ──
const paymentSchema = z.object({
  invoiceId: z.string().min(1),
  amount: z.coerce.number().positive(),
  currency: z.enum(['UGX', 'USD', 'KES', 'TZS', 'RWF']).default('UGX'),
  paymentMethod: z.enum(PAYMENT_METHODS),
  referenceNumber: z.string().trim().max(120).optional().nullable(),
  payerName: z.string().trim().max(120).optional().nullable(),
  payerPhone: z.string().trim().max(40).optional().nullable(),
  paymentDate: z.string().min(4),
  notes: z.string().trim().max(500).optional().nullable(),
});

router.get('/payments', authenticate, authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'VIEWER'), (req: AuthedRequest, res: Response) => {
  const { invoiceId, method } = req.query as { invoiceId?: string; method?: string };
  const conditions: string[] = ['1 = 1'];
  const params: unknown[] = [];

  if (invoiceId) {
    conditions.push('p.invoiceId = ?');
    params.push(invoiceId);
  }
  if (method) {
    conditions.push('p.paymentMethod = ?');
    params.push(method);
  }

  const rows = db
    .prepare(`
      SELECT p.*, i.invoiceNumber, i.totalAmount as invoiceTotal, c.name as companyName, u.name as recordedByName
      FROM payments p
      JOIN invoices i ON i.id = p.invoiceId
      JOIN companies c ON c.id = i.companyId
      LEFT JOIN users u ON u.id = p.recordedById
      WHERE ${conditions.join(' AND ')}
      ORDER BY p.paymentDate DESC, p.createdAt DESC
    `)
    .all(...params);

  res.json({ data: rows });
});

router.post(
  '/payments',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = paymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid payment record', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const invoice = db
      .prepare('SELECT id, totalAmount, paidAmount, balanceDue, status FROM invoices WHERE id = ?')
      .get(d.invoiceId) as { id: string; totalAmount: number; paidAmount: number; balanceDue: number; status: string } | undefined;

    if (!invoice) {
      res.status(404).json({ message: 'Invoice not found' });
      return;
    }
    if (invoice.status === 'CANCELLED') {
      res.status(400).json({ message: 'Cannot record payment against a cancelled invoice.' });
      return;
    }

    const paymentId = newId();
    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO payments (id, invoiceId, amount, currency, paymentMethod, referenceNumber, payerName, payerPhone, paymentDate, reconciliationStatus, notes, recordedById)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'RECORDED', ?, ?)
      `).run(
        paymentId, d.invoiceId, d.amount, d.currency, d.paymentMethod, d.referenceNumber || null,
        d.payerName || null, d.payerPhone || null, d.paymentDate, d.notes || null, req.user!.id
      );

      const sumRow = db.prepare('SELECT COALESCE(SUM(amount), 0) as paid FROM payments WHERE invoiceId = ?').get(d.invoiceId) as { paid: number };
      const newPaid = Number(sumRow.paid);
      const newBalance = Math.max(0, Number(invoice.totalAmount) - newPaid);
      const nextStatus = newBalance <= 0 ? 'PAID' : 'PARTIALLY_PAID';

      db.prepare(`
        UPDATE invoices
        SET paidAmount = ?,
            balanceDue = ?,
            status = ?,
            paidDate = CASE WHEN ? = 'PAID' THEN ? ELSE paidDate END,
            updatedAt = datetime('now')
        WHERE id = ?
      `).run(newPaid, newBalance, nextStatus, nextStatus, d.paymentDate, d.invoiceId);
    });
    tx();

    logActivity({
      userId: req.user!.id,
      action: 'RECORD_PAYMENT',
      entity: 'Payment',
      entityId: paymentId,
      ipAddress: getClientIp(req),
      metadata: { invoiceId: d.invoiceId, amount: d.amount, method: d.paymentMethod, referenceNumber: d.referenceNumber },
    });

    res.status(201).json(db.prepare('SELECT * FROM payments WHERE id = ?').get(paymentId));
  }
);

router.patch(
  '/payments/:id/reconcile',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'),
  (req: AuthedRequest, res: Response) => {
    const parsed = z.object({ reconciliationStatus: z.enum(['RECORDED', 'RECONCILED', 'FLAGGED']) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid reconciliation status' });
      return;
    }
    db.prepare('UPDATE payments SET reconciliationStatus = ? WHERE id = ?').run(
      parsed.data.reconciliationStatus,
      req.params.id
    );
    logActivity({ userId: req.user!.id, action: 'RECONCILE_PAYMENT', entity: 'Payment', entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
    res.json(db.prepare('SELECT * FROM payments WHERE id = ?').get(req.params.id));
  }
);

// ── EXPENSES & TRANSPORTER PAYABLES ──────────────────────────────────────────
const expenseSchema = z.object({
  shipmentId: z.string().optional().nullable(),
  vehicleId: z.string().optional().nullable(),
  transporterCompanyId: z.string().optional().nullable(),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.coerce.number().positive(),
  currency: z.enum(['UGX', 'USD', 'KES', 'TZS', 'RWF']).default('UGX'),
  paymentMethod: z.enum(PAYMENT_METHODS).default('CASH'),
  referenceNumber: z.string().trim().max(120).optional().nullable(),
  expenseDate: z.string().min(4),
  description: z.string().trim().min(2).max(400),
});

router.get('/expenses', authenticate, authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR', 'VIEWER'), (req: AuthedRequest, res: Response) => {
  const { category, shipmentId } = req.query as { category?: string; shipmentId?: string };
  const conditions: string[] = ['1 = 1'];
  const params: unknown[] = [];

  if (category) {
    conditions.push('e.category = ?');
    params.push(category);
  }
  if (shipmentId) {
    conditions.push('e.shipmentId = ?');
    params.push(shipmentId);
  }

  const rows = db
    .prepare(`
      SELECT e.*, s.shipmentNumber, s.trackingNumber, v.registrationNo as vehicleReg,
             c.name as transporterName, u.name as recordedByName
      FROM expenses e
      LEFT JOIN shipments s ON s.id = e.shipmentId
      LEFT JOIN vehicles v ON v.id = e.vehicleId
      LEFT JOIN companies c ON c.id = e.transporterCompanyId
      LEFT JOIN users u ON u.id = e.recordedById
      WHERE ${conditions.join(' AND ')}
      ORDER BY e.expenseDate DESC, e.createdAt DESC
    `)
    .all(...params);

  res.json({ data: rows });
});

router.post(
  '/expenses',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR'),
  (req: AuthedRequest, res: Response) => {
    const parsed = expenseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ message: 'Invalid expense record', errors: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const id = newId();
    db.prepare(`
      INSERT INTO expenses (id, shipmentId, vehicleId, transporterCompanyId, category, amount, currency, paymentMethod, referenceNumber, expenseDate, description, recordedById)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, d.shipmentId || null, d.vehicleId || null, d.transporterCompanyId || null,
      d.category, d.amount, d.currency, d.paymentMethod, d.referenceNumber || null,
      d.expenseDate, d.description, req.user!.id
    );
    logActivity({ userId: req.user!.id, action: 'CREATE_EXPENSE', entity: 'Expense', entityId: id, ipAddress: getClientIp(req), metadata: { category: d.category, amount: d.amount } });
    res.status(201).json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(id));
  }
);

// ── SHIPMENT PROFITABILITY ───────────────────────────────────────────────────
router.get('/profitability', authenticate, authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'VIEWER'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(`
      SELECT s.id, s.shipmentNumber, s.trackingNumber, s.originCity, s.destCity, s.cargoScope, s.status,
             c.name as shipperName,
             COALESCE(s.freightAmount, 0) as freightRevenue,
             COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.shipmentId = s.id AND e.category = 'FUEL'), 0) as fuelCost,
             COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.shipmentId = s.id AND e.category = 'TRANSPORTER_PAYOUT'), 0) as transporterCost,
             COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.shipmentId = s.id AND e.category NOT IN ('FUEL', 'TRANSPORTER_PAYOUT')), 0) as otherExpenses,
             COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.shipmentId = s.id), 0) as totalExpenses
      FROM shipments s
      JOIN companies c ON c.id = s.shipperCompanyId
      ORDER BY s.createdAt DESC
    `)
    .all() as Array<Record<string, number | string>>;

  const enriched = rows.map((r) => {
    const rev = Number(r.freightRevenue || 0);
    const exp = Number(r.totalExpenses || 0);
    const profit = rev - exp;
    return {
      ...r,
      netProfit: profit,
      marginPct: rev > 0 ? Number(((profit / rev) * 100).toFixed(1)) : 0,
    };
  });

  res.json({ data: enriched });
});

// ── REAL LIVE DASHBOARD ANALYTICS (Zero fake hardcoded percentages!) ─────────
router.get('/analytics/dashboard', authenticate, (_req: AuthedRequest, res: Response) => {
  const totalShipments = (db.prepare('SELECT COUNT(*) as c FROM shipments').get() as { c: number }).c;
  const activeShipments = (
    db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status NOT IN ('DELIVERED')`).get() as { c: number }
  ).c;
  const deliveredShipments = (
    db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status = 'DELIVERED'`).get() as { c: number }
  ).c;
  const delayedOrException = (
    db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status IN ('DELAYED', 'EXCEPTION_REPORTED')`).get() as { c: number }
  ).c;

  // Real calculated On-Time Delivery Rate from actualDelivery <= expectedDelivery
  const onTimeStats = db
    .prepare(`
      SELECT
        COUNT(*) as evaluated,
        SUM(CASE WHEN actualDelivery <= expectedDelivery THEN 1 ELSE 0 END) as onTime
      FROM shipments
      WHERE status = 'DELIVERED' AND actualDelivery IS NOT NULL AND expectedDelivery IS NOT NULL
    `)
    .get() as { evaluated: number; onTime: number | null };

  const onTimeRatePct =
    onTimeStats.evaluated > 0 ? Math.round(((onTimeStats.onTime || 0) / onTimeStats.evaluated) * 100) : null;

  const openRFQs = (db.prepare(`SELECT COUNT(*) as c FROM rfqs WHERE status IN ('OPEN', 'QUOTED')`).get() as { c: number }).c;
  const totalVehicles = (db.prepare('SELECT COUNT(*) as c FROM vehicles WHERE isActive = 1').get() as { c: number }).c;
  const totalDrivers = (db.prepare('SELECT COUNT(*) as c FROM drivers WHERE isActive = 1').get() as { c: number }).c;

  const finSummary = db
    .prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN totalAmount ELSE 0 END), 0) as totalBilled,
        COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN paidAmount ELSE 0 END), 0) as totalCollected,
        COALESCE(SUM(CASE WHEN status IN ('ISSUED', 'PARTIALLY_PAID', 'DISPUTED') THEN balanceDue ELSE 0 END), 0) as outstandingReceivables
      FROM invoices
    `)
    .get() as { totalBilled: number; totalCollected: number; outstandingReceivables: number };

  const totalExpenses = (db.prepare('SELECT COALESCE(SUM(amount), 0) as s FROM expenses').get() as { s: number }).s;

  const shipmentsByStatus = db
    .prepare('SELECT status, COUNT(*) as count FROM shipments GROUP BY status ORDER BY count DESC')
    .all();

  const corridorStats = db
    .prepare(`
      SELECT originCity || ' → ' || destCity as corridor,
             COUNT(*) as shipments,
             COALESCE(SUM(freightAmount), 0) as revenue
      FROM shipments
      GROUP BY originCity, destCity
      ORDER BY shipments DESC
      LIMIT 8
    `)
    .all();

  const expenseBreakdown = db
    .prepare('SELECT category, COALESCE(SUM(amount), 0) as amount FROM expenses GROUP BY category ORDER BY amount DESC')
    .all();

  const recentShipments = db
    .prepare(`
      SELECT s.id, s.shipmentNumber, s.trackingNumber, s.originCity, s.destCity, s.cargoScope, s.status,
             s.freightAmount, s.currency, s.loadingDate, c.name as shipperName,
             v.registrationNo as vehicleReg, d.name as driverName
      FROM shipments s
      JOIN companies c ON c.id = s.shipperCompanyId
      LEFT JOIN vehicles v ON v.id = s.vehicleId
      LEFT JOIN drivers d ON d.id = s.driverId
      ORDER BY s.createdAt DESC
      LIMIT 6
    `)
    .all();

  const activeMapPoints = db
    .prepare(`
      SELECT s.id, s.trackingNumber, s.originCity, s.destCity, s.status,
             COALESCE(g.lastLat, te.latitude) as lat,
             COALESCE(g.lastLng, te.longitude) as lng,
             v.registrationNo as vehicleReg,
             te.location as lastLocation
      FROM shipments s
      LEFT JOIN vehicles v ON v.id = s.vehicleId
      LEFT JOIN gps_devices g ON g.vehicleId = s.vehicleId
      LEFT JOIN tracking_events te ON te.id = (
        SELECT id FROM tracking_events WHERE shipmentId = s.id AND latitude IS NOT NULL ORDER BY recordedAt DESC LIMIT 1
      )
      WHERE s.status != 'DELIVERED'
    `)
    .all();

  res.json({
    summary: {
      totalShipments,
      activeShipments,
      deliveredShipments,
      delayedOrException,
      onTimeRatePct,
      evaluatedDeliveries: onTimeStats.evaluated,
      openRFQs,
      totalVehicles,
      totalDrivers,
      totalBilled: finSummary.totalBilled,
      totalCollected: finSummary.totalCollected,
      outstandingReceivables: finSummary.outstandingReceivables,
      totalExpenses,
      netOperatingMargin: finSummary.totalBilled - totalExpenses,
    },
    shipmentsByStatus,
    corridorStats,
    expenseBreakdown,
    recentShipments,
    activeMapPoints,
  });
});

// ── REPORTS & AUDIT LOGS ─────────────────────────────────────────────────────
router.get('/reports/summary', authenticate, authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'VIEWER'), (req: AuthedRequest, res: Response) => {
  const { from, to } = req.query as { from?: string; to?: string };

  const invWhere: string[] = ['1 = 1'];
  const invParams: unknown[] = [];
  if (from) { invWhere.push('i.invoiceDate >= ?'); invParams.push(from); }
  if (to) { invWhere.push('i.invoiceDate <= ?'); invParams.push(`${to}T23:59:59`); }

  const invoices = db
    .prepare(`
      SELECT i.*, s.shipmentNumber, s.trackingNumber, s.originCity, s.destCity, c.name as companyName
      FROM invoices i
      JOIN shipments s ON s.id = i.shipmentId
      JOIN companies c ON c.id = i.companyId
      WHERE ${invWhere.join(' AND ')}
      ORDER BY i.invoiceDate DESC
    `)
    .all(...invParams);

  const shpWhere: string[] = ['1 = 1'];
  const shpParams: unknown[] = [];
  if (from) { shpWhere.push('s.loadingDate >= ?'); shpParams.push(from); }
  if (to) { shpWhere.push('s.loadingDate <= ?'); shpParams.push(`${to}T23:59:59`); }

  const shipments = db
    .prepare(`
      SELECT s.*, c.name as shipperName, v.registrationNo as vehicleReg, d.name as driverName
      FROM shipments s
      JOIN companies c ON c.id = s.shipperCompanyId
      LEFT JOIN vehicles v ON v.id = s.vehicleId
      LEFT JOIN drivers d ON d.id = s.driverId
      WHERE ${shpWhere.join(' AND ')}
      ORDER BY s.loadingDate DESC
    `)
    .all(...shpParams);

  const expWhere: string[] = ['1 = 1'];
  const expParams: unknown[] = [];
  if (from) { expWhere.push('e.expenseDate >= ?'); expParams.push(from); }
  if (to) { expWhere.push('e.expenseDate <= ?'); expParams.push(`${to}T23:59:59`); }

  const expenses = db
    .prepare(`
      SELECT e.*, s.trackingNumber, v.registrationNo as vehicleReg, c.name as transporterName
      FROM expenses e
      LEFT JOIN shipments s ON s.id = e.shipmentId
      LEFT JOIN vehicles v ON v.id = e.vehicleId
      LEFT JOIN companies c ON c.id = e.transporterCompanyId
      WHERE ${expWhere.join(' AND ')}
      ORDER BY e.expenseDate DESC
    `)
    .all(...expParams);

  res.json({ invoices, shipments, expenses });
});

router.get('/audit-logs', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(`
      SELECT a.*, u.name as userName, u.email as userEmail, u.role as userRole
      FROM activity_logs a
      LEFT JOIN users u ON u.id = a.userId
      ORDER BY a.createdAt DESC
      LIMIT 150
    `)
    .all();
  res.json({ data: rows });
});

export default router;
