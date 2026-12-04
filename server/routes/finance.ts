import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { CURRENCIES, EXPENSE_CATEGORIES, PAYMENT_METHODS } from '../config.ts';
import { db, newId } from '../db.ts';
import { mirrorRowToSupabase, mirrorRowsToSupabase } from '../supabase.ts';
import { authenticate, authorize, type AuthedRequest } from '../middleware/auth.ts';
import { dispatchNotification } from '../utils/notifications.ts';
import {
  computeUgxAmount,
  generateCode,
  generateNextInvoiceNumber,
  getClientIp,
  logAudit,
} from '../utils/security.ts';

const router = Router();

// Public dashboard exposes aggregate operational indicators only. No customer, shipment,
// tracking identifier, financial, invoice, or employee-level records are returned.
router.get('/analytics/public-dashboard', (_req: Request, res: Response) => {
  const summary = db.prepare(
    `SELECT
      COUNT(*) AS totalShipments,
      COALESCE(SUM(CASE WHEN status NOT IN ('DELIVERED', 'CANCELLED') THEN 1 ELSE 0 END), 0) AS activeShipments,
      COALESCE(SUM(CASE WHEN status = 'DELIVERED' THEN 1 ELSE 0 END), 0) AS deliveredShipments,
      COALESCE(SUM(CASE WHEN status IN ('DELAYED', 'EXCEPTION_REPORTED') THEN 1 ELSE 0 END), 0) AS delayedShipments
     FROM shipments`
  ).get();
  res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=60');
  res.json({ summary });
});

// ══════════════════════════════════════════════════════════════════════════════
// 1. CUSTOMER RECEIVABLES LEDGER (Invoices, Line Items, Credit Notes, Receipts)
// ══════════════════════════════════════════════════════════════════════════════

const createCustomerInvoiceSchema = z.object({
  shipmentId: z.string().min(1),
  customerId: z.string().min(1),
  vatRate: z.coerce.number().min(0).max(50).default(0),
  currency: z.enum(CURRENCIES).default('UGX'),
  exchangeRate: z.coerce.number().positive().default(1),
  invoiceDate: z.string().min(4),
  dueDate: z.string().optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(2).max(240),
        quantity: z.coerce.number().positive().default(1),
        unitPrice: z.coerce.number().min(0),
      })
    )
    .min(1, 'Add at least one invoice line item.'),
});

router.get('/customer-invoices', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE', 'OPERATIONS', 'CUSTOMER'), (req: AuthedRequest, res: Response) => {
  const { status, search } = req.query as { status?: string; search?: string };
  const conditions = ['1 = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'CUSTOMER') {
    conditions.push('i.customerId = ?');
    params.push(req.user!.customerId || '');
  }
  if (status) {
    conditions.push('i.status = ?');
    params.push(status);
  }
  if (search) {
    conditions.push('(i.invoiceNumber LIKE ? OR s.trackingNumber LIKE ? OR c.companyName LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const invoices = db
    .prepare(
      `SELECT i.*, s.shipmentNumber, s.trackingNumber, s.originCity, s.originCountry, s.destCity, s.destCountry, s.waybillOrBlNo,
              c.companyName as customerName, c.address as customerAddress, c.phone as customerPhone, c.email as customerEmail, c.tin as customerTin
       FROM customer_invoices i
       JOIN shipments s ON s.id = i.shipmentId
       JOIN customers c ON c.id = i.customerId
       WHERE ${conditions.join(' AND ')}
       ORDER BY i.createdAt DESC`
    )
    .all(...params) as Array<Record<string, unknown>>;

  const enriched = invoices.map((inv) => ({
    ...inv,
    items: db.prepare('SELECT * FROM customer_invoice_items WHERE invoiceId = ?').all(inv.id),
    creditNotes: db.prepare('SELECT * FROM credit_notes WHERE invoiceId = ? ORDER BY issuedAt DESC').all(inv.id),
  }));

  res.json({ data: enriched });
});

router.post('/customer-invoices', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE'), (req: AuthedRequest, res: Response) => {
  const parsed = createCustomerInvoiceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid customer invoice payload', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const shp = db.prepare('SELECT id, customerId FROM shipments WHERE id = ?').get(d.shipmentId) as
    | { id: string; customerId: string }
    | undefined;
  if (!shp) {
    res.status(404).json({ message: 'Shipment not found.' });
    return;
  }
  if (!db.prepare('SELECT id FROM customers WHERE id = ?').get(d.customerId)) {
    res.status(404).json({ message: 'Customer not found.' });
    return;
  }
  if (shp.customerId !== d.customerId) {
    res.status(422).json({ message: 'Selected customer does not match the shipment owner.' });
    return;
  }
  const subtotal = d.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const vatAmount = Math.round((subtotal * d.vatRate) / 100);
  const totalAmount = subtotal + vatAmount;
  if (totalAmount <= 0) {
    res.status(422).json({ message: 'Invoice total must be greater than zero.' });
    return;
  }
  const fx = computeUgxAmount(totalAmount, d.currency, d.exchangeRate);

  const id = newId();
  const invoiceNumber = generateNextInvoiceNumber();

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO customer_invoices (
        id, invoiceNumber, shipmentId, customerId, subtotal, vatRate, vatAmount, creditNotesTotal,
        totalAmount, paidAmount, balanceDue, currency, exchangeRate, convertedTotalUgx, conversionDate,
        status, invoiceDate, dueDate, notes, createdById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, 0, ?, ?, ?, ?, ?, 'ISSUED', ?, ?, ?, ?)
    `).run(
      id, invoiceNumber, d.shipmentId, d.customerId, subtotal, d.vatRate, vatAmount,
      totalAmount, totalAmount, fx.currency, fx.exchangeRate, fx.convertedAmountUgx, fx.conversionDate,
      d.invoiceDate, d.dueDate || null, d.notes || null, req.user!.id
    );

    const itemStmt = db.prepare(`
      INSERT INTO customer_invoice_items (id, invoiceId, description, quantity, unitPrice, lineTotal)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const it of d.items) {
      itemStmt.run(newId(), id, it.description, it.quantity, it.unitPrice, it.quantity * it.unitPrice);
    }
  });
  tx();

  dispatchNotification({
    eventType: 'INVOICE_CREATED',
    title: `Invoice Issued: ${invoiceNumber}`,
    message: `Amount due: ${fx.currency} ${totalAmount.toLocaleString()}.`,
    entityType: 'CustomerInvoice',
    entityId: id,
    customerId: d.customerId,
    requestedExternalChannels: ['EMAIL'],
  });

  const createdInvoice = db.prepare('SELECT * FROM customer_invoices WHERE id = ?').get(id) as Record<string, unknown>;
  const createdItems = db.prepare('SELECT * FROM customer_invoice_items WHERE invoiceId = ?').all(id) as Array<Record<string, unknown>>;
  void mirrorRowToSupabase('customer_invoices', createdInvoice);
  if (createdItems.length > 0) void mirrorRowsToSupabase('customer_invoice_items', createdItems);

  logAudit({ userId: req.user!.id, action: 'CREATE_CUSTOMER_INVOICE', entity: 'CustomerInvoice', entityId: id, ipAddress: getClientIp(req), metadata: { invoiceNumber, totalAmount, currency: fx.currency, exchangeRate: fx.exchangeRate } });
  res.status(201).json(createdInvoice);
});

// Issue Credit Note against Customer Invoice
router.post('/customer-invoices/:id/credit-note', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    amount: z.coerce.number().positive(),
    reason: z.string().trim().min(4).max(400),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Valid credit amount and reason are required.' });
    return;
  }

  const inv = db.prepare('SELECT * FROM customer_invoices WHERE id = ?').get(req.params.id) as
    | { id: string; totalAmount: number; paidAmount: number; balanceDue: number; creditNotesTotal: number; currency: string; exchangeRate: number; status: string }
    | undefined;
  if (!inv || inv.status === 'CANCELLED') {
    res.status(404).json({ message: 'Active invoice not found' });
    return;
  }
  if (parsed.data.amount > Number(inv.balanceDue || 0) + 0.01) {
    res.status(422).json({
      message: `Credit note (${parsed.data.amount.toLocaleString()} ${inv.currency}) cannot exceed remaining invoice balance (${Number(inv.balanceDue).toLocaleString()} ${inv.currency}).`,
    });
    return;
  }

  const cnId = newId();
  const cnNumber = generateCode('BCL-CN');
  const fx = computeUgxAmount(parsed.data.amount, inv.currency, inv.exchangeRate);

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO credit_notes (id, creditNoteNumber, invoiceId, amount, currency, exchangeRate, convertedAmountUgx, reason, issuedById)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(cnId, cnNumber, inv.id, parsed.data.amount, inv.currency, inv.exchangeRate, fx.convertedAmountUgx, parsed.data.reason, req.user!.id);

    const newCreditTotal = Number(inv.creditNotesTotal || 0) + parsed.data.amount;
    const netReceivable = Math.max(0, Number(inv.totalAmount) - newCreditTotal);
    const newBalance = Math.max(0, netReceivable - Number(inv.paidAmount));
    const nextStatus = newBalance <= 0 ? 'PAID' : inv.paidAmount > 0 ? 'PARTIALLY_PAID' : 'ISSUED';

    db.prepare(`
      UPDATE customer_invoices SET creditNotesTotal = ?, balanceDue = ?, status = ?, updatedAt = datetime('now') WHERE id = ?
    `).run(newCreditTotal, newBalance, nextStatus, inv.id);
  });
  tx();

  const createdCn = db.prepare('SELECT * FROM credit_notes WHERE id = ?').get(cnId) as Record<string, unknown>;
  void mirrorRowToSupabase('credit_notes', createdCn);
  void mirrorRowToSupabase('customer_invoices', db.prepare('SELECT * FROM customer_invoices WHERE id = ?').get(inv.id) as Record<string, unknown>);

  logAudit({ userId: req.user!.id, action: 'ISSUE_CREDIT_NOTE', entity: 'CreditNote', entityId: cnId, ipAddress: getClientIp(req), metadata: { invoiceId: inv.id, amount: parsed.data.amount } });
  res.status(201).json(createdCn);
});

// Customer Payments (Manual Reconciliation — never blindly marks paid without reconciling full balance!)
router.get('/customer-payments', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE', 'OPERATIONS', 'CUSTOMER'), (req: AuthedRequest, res: Response) => {
  const conditions = ['1 = 1'];
  const params: unknown[] = [];
  if (req.user!.role === 'CUSTOMER') {
    conditions.push('i.customerId = ?');
    params.push(req.user!.customerId || '');
  }
  const rows = db
    .prepare(
      `SELECT p.*, i.invoiceNumber, i.totalAmount as invoiceTotal, i.balanceDue as invoiceBalance,
              c.companyName as customerName, u.name as recordedByName
       FROM customer_payments p
       JOIN customer_invoices i ON i.id = p.invoiceId
       JOIN customers c ON c.id = i.customerId
       LEFT JOIN users u ON u.id = p.recordedById
       WHERE ${conditions.join(' AND ')}
       ORDER BY p.paymentDate DESC, p.createdAt DESC`
    )
    .all(...params);
  res.json({ data: rows });
});

router.post('/customer-payments', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    invoiceId: z.string().min(1),
    amount: z.coerce.number().positive(),
    currency: z.enum(CURRENCIES).default('UGX'),
    exchangeRate: z.coerce.number().positive().default(1),
    paymentMethod: z.enum(PAYMENT_METHODS),
    referenceNumber: z.string().trim().max(120).optional().nullable(),
    payerName: z.string().trim().max(120).optional().nullable(),
    payerPhone: z.string().trim().max(40).optional().nullable(),
    paymentDate: z.string().min(4),
    notes: z.string().trim().max(500).optional().nullable(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid payment record', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const inv = db
    .prepare('SELECT id, invoiceNumber, customerId, totalAmount, creditNotesTotal, paidAmount, balanceDue, status, currency FROM customer_invoices WHERE id = ?')
    .get(d.invoiceId) as
    | { id: string; invoiceNumber: string; customerId: string; totalAmount: number; creditNotesTotal: number; paidAmount: number; balanceDue: number; status: string; currency: string }
    | undefined;

  if (!inv || inv.status === 'CANCELLED') {
    res.status(404).json({ message: 'Active customer invoice not found.' });
    return;
  }
  if (d.currency !== inv.currency) {
    res.status(422).json({
      message: `Payment currency (${d.currency}) must match invoice currency (${inv.currency}).`,
    });
    return;
  }
  if (d.amount > Number(inv.balanceDue || 0) + 0.01) {
    res.status(422).json({
      message: `Payment exceeds remaining balance due (${Number(inv.balanceDue).toLocaleString()} ${inv.currency}).`,
    });
    return;
  }

  const fx = computeUgxAmount(d.amount, d.currency, d.exchangeRate);
  const paymentId = newId();
  const receiptNumber = generateCode('BCL-RCP');

  try {
    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO customer_payments (
          id, receiptNumber, invoiceId, amount, currency, exchangeRate, convertedAmountUgx, conversionDate,
          paymentMethod, referenceNumber, payerName, payerPhone, paymentDate, reconciliationStatus, notes, recordedById
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RECORDED', ?, ?)
      `).run(
        paymentId, receiptNumber, inv.id, d.amount, fx.currency, fx.exchangeRate, fx.convertedAmountUgx,
        fx.conversionDate, d.paymentMethod, d.referenceNumber || null, d.payerName || null,
        d.payerPhone || null, d.paymentDate, d.notes || null, req.user!.id
      );

      // Reconcile actual sum of recorded payments against net invoice balance (total - credit notes)
      const paidSum = (db.prepare('SELECT COALESCE(SUM(amount), 0) as s FROM customer_payments WHERE invoiceId = ?').get(inv.id) as { s: number }).s;
      const netTotal = Math.max(0, Number(inv.totalAmount) - Number(inv.creditNotesTotal || 0));
      const newBalance = Math.max(0, netTotal - paidSum);
      const nextStatus = newBalance <= 0.01 ? 'PAID' : 'PARTIALLY_PAID';

      db.prepare(`
        UPDATE customer_invoices
        SET paidAmount = ?, balanceDue = ?, status = ?, paidDate = CASE WHEN ? = 'PAID' THEN ? ELSE paidDate END, updatedAt = datetime('now')
        WHERE id = ?
      `).run(paidSum, newBalance, nextStatus, nextStatus, d.paymentDate, inv.id);
    });
    tx();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ message: 'Duplicate payment reference detected for this invoice and payment method.' });
      return;
    }
    throw err;
  }

  dispatchNotification({
    eventType: 'PAYMENT_CONFIRMED',
    title: `Payment Receipt ${receiptNumber}`,
    message: `Received ${fx.currency} ${d.amount.toLocaleString()} against ${inv.invoiceNumber}.`,
    entityType: 'CustomerInvoice',
    entityId: inv.id,
    customerId: inv.customerId,
    requestedExternalChannels: ['EMAIL'],
  });

  const createdPayment = db.prepare('SELECT * FROM customer_payments WHERE id = ?').get(paymentId) as Record<string, unknown>;
  void mirrorRowToSupabase('customer_payments', createdPayment);
  void mirrorRowToSupabase('customer_invoices', db.prepare('SELECT * FROM customer_invoices WHERE id = ?').get(inv.id) as Record<string, unknown>);

  logAudit({ userId: req.user!.id, action: 'RECORD_CUSTOMER_PAYMENT', entity: 'CustomerPayment', entityId: paymentId, ipAddress: getClientIp(req), metadata: { receiptNumber, amount: d.amount, method: d.paymentMethod, ref: d.referenceNumber } });
  res.status(201).json(createdPayment);
});

router.patch('/customer-payments/:id/reconcile', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({ reconciliationStatus: z.enum(['RECORDED', 'RECONCILED', 'FLAGGED']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid reconciliation status' });
    return;
  }
  if (!db.prepare('SELECT id FROM customer_payments WHERE id = ?').get(req.params.id)) {
    res.status(404).json({ message: 'Customer payment record not found' });
    return;
  }
  db.prepare('UPDATE customer_payments SET reconciliationStatus = ? WHERE id = ?').run(parsed.data.reconciliationStatus, req.params.id);
  const reconciledPayment = db.prepare('SELECT * FROM customer_payments WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('customer_payments', reconciledPayment);
  logAudit({ userId: req.user!.id, action: 'RECONCILE_CUSTOMER_PAYMENT', entity: 'CustomerPayment', entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
  res.json(reconciledPayment);
});

// ══════════════════════════════════════════════════════════════════════════════
// 2. SUPPLIER PAYABLES LEDGER (Transporter Invoices, Settlements & Direct Costs)
// ══════════════════════════════════════════════════════════════════════════════

router.get('/transporter-invoices', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE', 'OPERATIONS', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const conditions = ['1 = 1'];
  const params: unknown[] = [];
  if (req.user!.role === 'TRANSPORTER_ADMIN') {
    conditions.push('ti.transporterId = ?');
    params.push(req.user!.transporterId || '');
  }
  const rows = db
    .prepare(
      `SELECT ti.*, t.businessName as transporterName, t.bankName, t.bankAccountNo, t.mobileMoneyProvider, t.mobileMoneyNumber,
              s.trackingNumber, s.originCity, s.destCity, ta.assignmentNumber, ta.agreedAmount as contractedAmount,
              u.name as approvedByName
       FROM transporter_invoices ti
       JOIN transporters t ON t.id = ti.transporterId
       JOIN shipments s ON s.id = ti.shipmentId
       LEFT JOIN transporter_assignments ta ON ta.id = ti.assignmentId
       LEFT JOIN users u ON u.id = ti.approvedById
       WHERE ${conditions.join(' AND ')}
       ORDER BY ti.createdAt DESC`
    )
    .all(...params);
  res.json({ data: rows });
});

router.post('/transporter-invoices', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE', 'OPERATIONS', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    supplierInvoiceNo: z.string().trim().min(2).max(80),
    shipmentId: z.string().min(1),
    assignmentId: z.string().optional().nullable(),
    transporterId: z.string().optional(),
    amount: z.coerce.number().positive(),
    currency: z.enum(CURRENCIES).default('UGX'),
    exchangeRate: z.coerce.number().positive().default(1),
    invoiceDate: z.string().min(4),
    dueDate: z.string().optional().nullable(),
    notes: z.string().trim().max(600).optional().nullable(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid transporter invoice details', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const transporterId = req.user!.role === 'TRANSPORTER_ADMIN' ? req.user!.transporterId : d.transporterId;
  if (!transporterId) {
    res.status(422).json({ message: 'Transporter is required.' });
    return;
  }
  if (!db.prepare('SELECT id FROM shipments WHERE id = ?').get(d.shipmentId)) {
    res.status(404).json({ message: 'Shipment not found.' });
    return;
  }
  if (!db.prepare('SELECT id FROM transporters WHERE id = ?').get(transporterId)) {
    res.status(404).json({ message: 'Transporter not found.' });
    return;
  }
  if (d.assignmentId) {
    const asg = db.prepare('SELECT id, shipmentId, transporterId FROM transporter_assignments WHERE id = ?').get(d.assignmentId) as
      | { id: string; shipmentId: string; transporterId: string }
      | undefined;
    if (!asg || asg.shipmentId !== d.shipmentId || asg.transporterId !== transporterId) {
      res.status(422).json({ message: 'Selected assignment does not match the shipment and transporter.' });
      return;
    }
  }

  const fx = computeUgxAmount(d.amount, d.currency, d.exchangeRate);
  const id = newId();
  const initialStatus = ['SUPER_ADMIN', 'MANAGEMENT', 'FINANCE'].includes(req.user!.role) ? 'APPROVED' : 'PENDING_APPROVAL';

  try {
    db.prepare(`
      INSERT INTO transporter_invoices (
        id, supplierInvoiceNo, shipmentId, assignmentId, transporterId, amount, paidAmount, balanceDue,
        currency, exchangeRate, convertedAmountUgx, conversionDate, status, invoiceDate, dueDate,
        approvedById, approvedAt, notes, submittedById
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, d.supplierInvoiceNo, d.shipmentId, d.assignmentId || null, transporterId,
      d.amount, d.amount, fx.currency, fx.exchangeRate, fx.convertedAmountUgx, fx.conversionDate,
      initialStatus, d.invoiceDate, d.dueDate || null,
      initialStatus === 'APPROVED' ? req.user!.id : null,
      initialStatus === 'APPROVED' ? new Date().toISOString() : null,
      d.notes || null, req.user!.id
    );
  } catch {
    res.status(409).json({ message: 'Duplicate supplier invoice number for this transporter.' });
    return;
  }

  const createdTinv = db.prepare('SELECT * FROM transporter_invoices WHERE id = ?').get(id) as Record<string, unknown>;
  void mirrorRowToSupabase('transporter_invoices', createdTinv);
  logAudit({ userId: req.user!.id, action: 'CREATE_TRANSPORTER_INVOICE', entity: 'TransporterInvoice', entityId: id, ipAddress: getClientIp(req), metadata: { supplierInvoiceNo: d.supplierInvoiceNo, amount: d.amount } });
  res.status(201).json(createdTinv);
});

router.patch('/transporter-invoices/:id/approve', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({ status: z.enum(['APPROVED', 'DISPUTED', 'CANCELLED']) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid status' });
    return;
  }
  const existing = db.prepare('SELECT id, status, paidAmount FROM transporter_invoices WHERE id = ?').get(req.params.id) as
    | { id: string; status: string; paidAmount: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ message: 'Transporter invoice not found' });
    return;
  }
  if ((existing.status === 'PAID' || existing.status === 'PARTIALLY_PAID' || Number(existing.paidAmount || 0) > 0) && parsed.data.status !== 'APPROVED') {
    res.status(409).json({ message: `Cannot mark a paid or partially settled transporter invoice as ${parsed.data.status}.` });
    return;
  }
  db.prepare(`
    UPDATE transporter_invoices
    SET status = ?, approvedById = ?, approvedAt = datetime('now'), updatedAt = datetime('now')
    WHERE id = ?
  `).run(parsed.data.status, req.user!.id, req.params.id);
  const approvedTinv = db.prepare('SELECT * FROM transporter_invoices WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('transporter_invoices', approvedTinv);
  logAudit({ userId: req.user!.id, action: 'APPROVE_TRANSPORTER_INVOICE', entity: 'TransporterInvoice', entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
  res.json(approvedTinv);
});

router.get('/transporter-payments', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const conditions = ['1 = 1'];
  const params: unknown[] = [];
  if (req.user!.role === 'TRANSPORTER_ADMIN') {
    conditions.push('ti.transporterId = ?');
    params.push(req.user!.transporterId || '');
  }
  const rows = db
    .prepare(
      `SELECT tp.*, ti.supplierInvoiceNo, t.businessName as transporterName, s.trackingNumber, u.name as recordedByName
       FROM transporter_payments tp
       JOIN transporter_invoices ti ON ti.id = tp.transporterInvoiceId
       JOIN transporters t ON t.id = ti.transporterId
       JOIN shipments s ON s.id = ti.shipmentId
       LEFT JOIN users u ON u.id = tp.recordedById
       WHERE ${conditions.join(' AND ')}
       ORDER BY tp.paymentDate DESC, tp.createdAt DESC`
    )
    .all(...params);
  res.json({ data: rows });
});

router.post('/transporter-payments', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    transporterInvoiceId: z.string().min(1),
    amount: z.coerce.number().positive(),
    currency: z.enum(CURRENCIES).default('UGX'),
    exchangeRate: z.coerce.number().positive().default(1),
    paymentMethod: z.enum(PAYMENT_METHODS),
    referenceNumber: z.string().trim().max(120).optional().nullable(),
    paymentDate: z.string().min(4),
    notes: z.string().trim().max(500).optional().nullable(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid transporter settlement payload', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const tinv = db
    .prepare('SELECT * FROM transporter_invoices WHERE id = ?')
    .get(d.transporterInvoiceId) as
    | { id: string; transporterId: string; supplierInvoiceNo: string; amount: number; balanceDue: number; currency: string; status: string }
    | undefined;

  if (!tinv) {
    res.status(404).json({ message: 'Transporter invoice not found.' });
    return;
  }
  if (tinv.status === 'PENDING_APPROVAL') {
    res.status(400).json({ message: 'Approve this transporter invoice before recording a settlement payout.' });
    return;
  }
  if (tinv.status === 'CANCELLED') {
    res.status(400).json({ message: 'Cannot settle a cancelled supplier invoice.' });
    return;
  }
  if (d.currency !== tinv.currency) {
    res.status(422).json({
      message: `Settlement currency (${d.currency}) must match supplier invoice currency (${tinv.currency}).`,
    });
    return;
  }
  if (d.amount > Number(tinv.balanceDue || 0) + 0.01) {
    res.status(422).json({
      message: `Settlement payout exceeds remaining balance due (${Number(tinv.balanceDue).toLocaleString()} ${tinv.currency}).`,
    });
    return;
  }

  const fx = computeUgxAmount(d.amount, d.currency, d.exchangeRate);
  const payId = newId();
  const voucherNumber = generateCode('BCL-PAY');

  try {
    const tx = db.transaction(() => {
      db.prepare(`
        INSERT INTO transporter_payments (
          id, voucherNumber, transporterInvoiceId, amount, currency, exchangeRate, convertedAmountUgx, conversionDate,
          paymentMethod, referenceNumber, paymentDate, reconciliationStatus, notes, recordedById
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'RECONCILED', ?, ?)
      `).run(
        payId, voucherNumber, tinv.id, d.amount, fx.currency, fx.exchangeRate, fx.convertedAmountUgx,
        fx.conversionDate, d.paymentMethod, d.referenceNumber || null, d.paymentDate, d.notes || null, req.user!.id
      );

      const paidSum = (db.prepare('SELECT COALESCE(SUM(amount), 0) as s FROM transporter_payments WHERE transporterInvoiceId = ?').get(tinv.id) as { s: number }).s;
      const newBalance = Math.max(0, Number(tinv.amount) - paidSum);
      const nextStatus = newBalance <= 0.01 ? 'PAID' : 'PARTIALLY_PAID';

      db.prepare(`
        UPDATE transporter_invoices SET paidAmount = ?, balanceDue = ?, status = ?, updatedAt = datetime('now') WHERE id = ?
      `).run(paidSum, newBalance, nextStatus, tinv.id);
    });
    tx();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('UNIQUE')) {
      res.status(409).json({ message: 'Duplicate payout reference detected for this transporter invoice.' });
      return;
    }
    throw err;
  }

  dispatchNotification({
    eventType: 'PAYMENT_CONFIRMED',
    title: `Settlement Voucher Issued: ${voucherNumber}`,
    message: `Paid ${fx.currency} ${d.amount.toLocaleString()} for invoice ${tinv.supplierInvoiceNo}.`,
    entityType: 'TransporterInvoice',
    entityId: tinv.id,
    transporterId: tinv.transporterId,
  });

  const createdPayout = db.prepare('SELECT * FROM transporter_payments WHERE id = ?').get(payId) as Record<string, unknown>;
  void mirrorRowToSupabase('transporter_payments', createdPayout);
  void mirrorRowToSupabase('transporter_invoices', db.prepare('SELECT * FROM transporter_invoices WHERE id = ?').get(tinv.id) as Record<string, unknown>);

  logAudit({ userId: req.user!.id, action: 'RECORD_TRANSPORTER_PAYMENT', entity: 'TransporterPayment', entityId: payId, ipAddress: getClientIp(req), metadata: { voucherNumber, amount: d.amount } });
  res.status(201).json(createdPayout);
});

// ══════════════════════════════════════════════════════════════════════════════
// 3. OTHER DIRECT SHIPMENT EXPENSES (Clearing, Duties, Handling/Storage, Port)
// ══════════════════════════════════════════════════════════════════════════════

router.get('/expenses', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const { category, shipmentId } = req.query as { category?: string; shipmentId?: string };
  const conditions = ['1 = 1'];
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
    .prepare(
      `SELECT e.*, s.trackingNumber, s.originCity, s.destCity, ca.companyName as clearingAgentName, u.name as recordedByName
       FROM shipment_expenses e
       JOIN shipments s ON s.id = e.shipmentId
       LEFT JOIN clearing_agents ca ON ca.id = e.clearingAgentId
       LEFT JOIN users u ON u.id = e.recordedById
       WHERE ${conditions.join(' AND ')}
       ORDER BY e.expenseDate DESC, e.createdAt DESC`
    )
    .all(...params);
  res.json({ data: rows });
});

router.post('/expenses', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    shipmentId: z.string().min(1),
    clearingAgentId: z.string().optional().nullable(),
    customsCaseId: z.string().optional().nullable(),
    category: z.enum(EXPENSE_CATEGORIES),
    vendorName: z.string().trim().max(160).optional().nullable(),
    description: z.string().trim().min(2).max(400),
    amount: z.coerce.number().positive(),
    paidAmount: z.coerce.number().min(0).default(0),
    currency: z.enum(CURRENCIES).default('UGX'),
    exchangeRate: z.coerce.number().positive().default(1),
    paymentMethod: z.enum(PAYMENT_METHODS).optional().nullable(),
    referenceNumber: z.string().trim().max(120).optional().nullable(),
    expenseDate: z.string().min(4),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid shipment expense', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (!db.prepare('SELECT id FROM shipments WHERE id = ?').get(d.shipmentId)) {
    res.status(404).json({ message: 'Shipment not found.' });
    return;
  }
  if (d.clearingAgentId && !db.prepare('SELECT id FROM clearing_agents WHERE id = ?').get(d.clearingAgentId)) {
    res.status(422).json({ message: 'Clearing agent not found.' });
    return;
  }
  if (d.customsCaseId && !db.prepare('SELECT id FROM customs_cases WHERE id = ? AND shipmentId = ?').get(d.customsCaseId, d.shipmentId)) {
    res.status(422).json({ message: 'Customs case does not belong to this shipment.' });
    return;
  }
  if (d.paidAmount > d.amount + 0.01) {
    res.status(422).json({ message: 'Paid amount cannot exceed total expense amount.' });
    return;
  }
  const fx = computeUgxAmount(d.amount, d.currency, d.exchangeRate);
  const paymentStatus = d.paidAmount >= d.amount - 0.01 ? 'PAID' : d.paidAmount > 0 ? 'PARTIALLY_PAID' : 'ACCRUED';
  const id = newId();

  db.prepare(`
    INSERT INTO shipment_expenses (
      id, shipmentId, clearingAgentId, customsCaseId, category, vendorName, description,
      amount, paidAmount, paymentStatus, currency, exchangeRate, convertedAmountUgx, conversionDate,
      paymentMethod, referenceNumber, expenseDate, recordedById
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, d.shipmentId, d.clearingAgentId || null, d.customsCaseId || null, d.category,
    d.vendorName || null, d.description, d.amount, d.paidAmount, paymentStatus,
    fx.currency, fx.exchangeRate, fx.convertedAmountUgx, fx.conversionDate,
    d.paymentMethod || null, d.referenceNumber || null, d.expenseDate, req.user!.id
  );

  const createdExpense = db.prepare('SELECT * FROM shipment_expenses WHERE id = ?').get(id) as Record<string, unknown>;
  void mirrorRowToSupabase('shipment_expenses', createdExpense);
  logAudit({ userId: req.user!.id, action: 'CREATE_SHIPMENT_EXPENSE', entity: 'ShipmentExpense', entityId: id, ipAddress: getClientIp(req), metadata: { category: d.category, amount: d.amount } });
  res.status(201).json(createdExpense);
});

router.patch('/expenses/:id/pay', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    paidAmount: z.coerce.number().positive(),
    paymentMethod: z.enum(PAYMENT_METHODS),
    referenceNumber: z.string().trim().max(120).optional().nullable(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Valid payment amount and method required.' });
    return;
  }
  const exp = db.prepare('SELECT amount, paidAmount, paymentStatus, currency FROM shipment_expenses WHERE id = ?').get(req.params.id) as
    | { amount: number; paidAmount: number; paymentStatus: string; currency: string }
    | undefined;
  if (!exp) {
    res.status(404).json({ message: 'Expense not found' });
    return;
  }
  const remaining = Math.max(0, Number(exp.amount) - Number(exp.paidAmount || 0));
  if (exp.paymentStatus === 'PAID' || remaining <= 0.01) {
    res.status(400).json({ message: 'This expense is already fully paid.' });
    return;
  }
  if (parsed.data.paidAmount > remaining + 0.01) {
    res.status(422).json({
      message: `Settlement amount (${parsed.data.paidAmount.toLocaleString()} ${exp.currency}) exceeds remaining unpaid balance (${remaining.toLocaleString()} ${exp.currency}).`,
    });
    return;
  }
  const newPaid = Math.min(exp.amount, Number(exp.paidAmount || 0) + parsed.data.paidAmount);
  const status = newPaid >= exp.amount - 0.01 ? 'PAID' : 'PARTIALLY_PAID';
  db.prepare(`
    UPDATE shipment_expenses SET paidAmount = ?, paymentStatus = ?, paymentMethod = ?, referenceNumber = COALESCE(?, referenceNumber), updatedAt = datetime('now')
    WHERE id = ?
  `).run(newPaid, status, parsed.data.paymentMethod, parsed.data.referenceNumber || null, req.params.id);
  const settledExpense = db.prepare('SELECT * FROM shipment_expenses WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('shipment_expenses', settledExpense);
  logAudit({ userId: req.user!.id, action: 'SETTLE_SHIPMENT_EXPENSE', entity: 'ShipmentExpense', entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
  res.json(settledExpense);
});

// ══════════════════════════════════════════════════════════════════════════════
// 4. TRUE FREIGHT-FORWARDING PROFITABILITY (Accrued vs. Cash Contribution)
// ══════════════════════════════════════════════════════════════════════════════

router.get('/profitability', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT s.id, s.trackingNumber, s.shipmentNumber, s.originCity, s.destCity, s.shipmentMode, s.status,
              c.companyName as customerName,
              COALESCE(s.convertedRevenueUgx, 0) as agreedRevenueUgx,
              COALESCE((SELECT SUM(ci.convertedTotalUgx - (ci.creditNotesTotal * ci.exchangeRate)) FROM customer_invoices ci WHERE ci.shipmentId = s.id AND ci.status != 'CANCELLED'), 0) as customerBilledUgx,
              COALESCE((SELECT SUM(ci.paidAmount * ci.exchangeRate) FROM customer_invoices ci WHERE ci.shipmentId = s.id AND ci.status != 'CANCELLED'), 0) as customerReceivedUgx,
              COALESCE((SELECT SUM(ti.convertedAmountUgx) FROM transporter_invoices ti WHERE ti.shipmentId = s.id AND ti.status != 'CANCELLED'), 0) as transporterBilledUgx,
              COALESCE((SELECT SUM(ti.paidAmount * ti.exchangeRate) FROM transporter_invoices ti WHERE ti.shipmentId = s.id AND ti.status != 'CANCELLED'), 0) as transporterPaidUgx,
              COALESCE((SELECT SUM(e.convertedAmountUgx) FROM shipment_expenses e WHERE e.shipmentId = s.id AND e.category IN ('CLEARING_AGENT','CUSTOMS_DUTIES')), 0) as clearingCostUgx,
              COALESCE((SELECT SUM(e.convertedAmountUgx) FROM shipment_expenses e WHERE e.shipmentId = s.id AND e.category IN ('HANDLING_STORAGE','PORT_AIRPORT_CHARGES')), 0) as handlingCostUgx,
              COALESCE((SELECT SUM(e.convertedAmountUgx) FROM shipment_expenses e WHERE e.shipmentId = s.id AND e.category NOT IN ('CLEARING_AGENT','CUSTOMS_DUTIES','HANDLING_STORAGE','PORT_AIRPORT_CHARGES')), 0) as otherCostUgx,
              COALESCE((SELECT SUM(e.paidAmount * e.exchangeRate) FROM shipment_expenses e WHERE e.shipmentId = s.id), 0) as expensesPaidUgx
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       ORDER BY s.createdAt DESC`
    )
    .all() as Array<Record<string, number | string>>;

  const enriched = rows.map((r) => {
    const billed = Number(r.customerBilledUgx || 0);
    const revenueBasis = billed > 0 ? billed : Number(r.agreedRevenueUgx || 0);
    const received = Number(r.customerReceivedUgx || 0);
    const transporterAccrued = Number(r.transporterBilledUgx || 0);
    const transporterPaid = Number(r.transporterPaidUgx || 0);
    const clearing = Number(r.clearingCostUgx || 0);
    const handling = Number(r.handlingCostUgx || 0);
    const other = Number(r.otherCostUgx || 0);
    const totalAccruedCosts = transporterAccrued + clearing + handling + other;
    const totalCashPaidOut = transporterPaid + Number(r.expensesPaidUgx || 0);
    const grossContributionAccrued = revenueBasis - totalAccruedCosts;
    const cashContribution = received - totalCashPaidOut;

    return {
      ...r,
      revenueBasisUgx: revenueBasis,
      totalAccruedCostsUgx: totalAccruedCosts,
      totalCashPaidOutUgx: totalCashPaidOut,
      grossContributionUgx: grossContributionAccrued,
      grossMarginPct: revenueBasis > 0 ? Number(((grossContributionAccrued / revenueBasis) * 100).toFixed(1)) : 0,
      cashContributionUgx: cashContribution,
    };
  });

  res.json({ data: enriched });
});

// ══════════════════════════════════════════════════════════════════════════════
// 5. EXECUTIVE MANAGEMENT DASHBOARD & ANALYTICS (100% Real Computed Queries)
// ══════════════════════════════════════════════════════════════════════════════

router.get('/analytics/dashboard', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'), (_req: AuthedRequest, res: Response) => {
  const totalShipments = (db.prepare('SELECT COUNT(*) as c FROM shipments').get() as { c: number }).c;
  const activeShipments = (db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status NOT IN ('DELIVERED','CANCELLED')`).get() as { c: number }).c;
  const awaitingCollection = (db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status IN ('BOOKING_RECEIVED','AWAITING_COLLECTION')`).get() as { c: number }).c;
  const pendingBookings = awaitingCollection;
  const inTransit = (db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status IN ('CARGO_COLLECTED','DISPATCHED','IN_TRANSIT','OUT_FOR_DELIVERY')`).get() as { c: number }).c;
  const customsPending = (db.prepare(`SELECT COUNT(*) as c FROM customs_cases WHERE status != 'CLEARED'`).get() as { c: number }).c;
  const delayedShipments = (db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status IN ('DELAYED','EXCEPTION_REPORTED')`).get() as { c: number }).c;
  const completedShipments = (db.prepare(`SELECT COUNT(*) as c FROM shipments WHERE status = 'DELIVERED'`).get() as { c: number }).c;
  const pendingQuotations = (db.prepare(`SELECT COUNT(*) as c FROM customer_quotations WHERE status IN ('REQUESTED','DRAFT','SENT')`).get() as { c: number }).c;
  const openRfqs = (db.prepare(`SELECT COUNT(*) as c FROM rfqs WHERE status IN ('OPEN','QUOTED')`).get() as { c: number }).c;
  const verifiedTransporters = (db.prepare(`SELECT COUNT(*) as c FROM transporters WHERE isActive = 1 AND verificationStatus = 'VERIFIED'`).get() as { c: number }).c;
  const pendingVerificationTransporters = (db.prepare(`SELECT COUNT(*) as c FROM transporters WHERE isActive = 1 AND verificationStatus = 'PENDING_VERIFICATION'`).get() as { c: number }).c;

  // Customer AR totals (UGX)
  const ar = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN convertedTotalUgx - (creditNotesTotal * exchangeRate) ELSE 0 END), 0) as totalBilledUgx,
         COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN paidAmount * exchangeRate ELSE 0 END), 0) as totalCollectedUgx,
         COALESCE(SUM(CASE WHEN status IN ('ISSUED','PARTIALLY_PAID','DISPUTED') THEN balanceDue * exchangeRate ELSE 0 END), 0) as customerReceivablesUgx,
         SUM(CASE WHEN status IN ('ISSUED','PARTIALLY_PAID','DISPUTED') AND balanceDue > 0 THEN 1 ELSE 0 END) as outstandingInvoicesCount
       FROM customer_invoices`
    )
    .get() as { totalBilledUgx: number; totalCollectedUgx: number; customerReceivablesUgx: number; outstandingInvoicesCount: number | null };

  // Supplier AP totals (UGX)
  const ap = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN convertedAmountUgx ELSE 0 END), 0) as transporterAccruedUgx,
         COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN paidAmount * exchangeRate ELSE 0 END), 0) as transporterPaidUgx,
         COALESCE(SUM(CASE WHEN status IN ('PENDING_APPROVAL','APPROVED','PARTIALLY_PAID') THEN balanceDue * exchangeRate ELSE 0 END), 0) as transporterPayablesDueUgx
       FROM transporter_invoices`
    )
    .get() as { transporterAccruedUgx: number; transporterPaidUgx: number; transporterPayablesDueUgx: number };

  const expTotals = db
    .prepare(
      `SELECT
         COALESCE(SUM(convertedAmountUgx), 0) as otherAccruedUgx,
         COALESCE(SUM(paidAmount * exchangeRate), 0) as otherPaidUgx,
         COALESCE(SUM((amount - paidAmount) * exchangeRate), 0) as otherPayablesDueUgx
       FROM shipment_expenses`
    )
    .get() as { otherAccruedUgx: number; otherPaidUgx: number; otherPayablesDueUgx: number };

  const totalAccruedCostsUgx = ap.transporterAccruedUgx + expTotals.otherAccruedUgx;
  const grossContributionUgx = ar.totalBilledUgx - totalAccruedCostsUgx;
  const grossMarginPct = ar.totalBilledUgx > 0 ? Number(((grossContributionUgx / ar.totalBilledUgx) * 100).toFixed(1)) : 0;

  // Average delivery time (days) on delivered shipments
  const deliveryTiming = db
    .prepare(
      `SELECT AVG(julianday(actualDelivery) - julianday(bookingDate)) as avgDays,
              COUNT(*) as deliveredCount,
              SUM(CASE WHEN deliveryDeadline IS NOT NULL AND actualDelivery <= deliveryDeadline THEN 1 ELSE 0 END) as onTimeCount,
              SUM(CASE WHEN deliveryDeadline IS NOT NULL THEN 1 ELSE 0 END) as deadlineEvaluated
       FROM shipments WHERE status = 'DELIVERED' AND actualDelivery IS NOT NULL`
    )
    .get() as { avgDays: number | null; deliveredCount: number; onTimeCount: number | null; deadlineEvaluated: number };

  // Average customs clearance duration (hours)
  const customsTiming = db
    .prepare(
      `SELECT AVG((julianday(clearedAt) - julianday(submittedAt)) * 24) as avgHours, COUNT(*) as clearedCount
       FROM customs_cases WHERE status = 'CLEARED' AND submittedAt IS NOT NULL AND clearedAt IS NOT NULL`
    )
    .get() as { avgHours: number | null; clearedCount: number };

  // Route profitability breakdown
  const routeProfitability = db
    .prepare(
      `SELECT s.originCity || ' → ' || s.destCity as corridor,
              COUNT(*) as shipments,
              COALESCE(SUM(s.convertedRevenueUgx), 0) as revenueUgx,
              COALESCE(SUM(
                COALESCE((SELECT SUM(ti.convertedAmountUgx) FROM transporter_invoices ti WHERE ti.shipmentId = s.id AND ti.status != 'CANCELLED'), 0) +
                COALESCE((SELECT SUM(e.convertedAmountUgx) FROM shipment_expenses e WHERE e.shipmentId = s.id), 0)
              ), 0) as directCostsUgx
       FROM shipments s
       GROUP BY s.originCity, s.destCity
       ORDER BY revenueUgx DESC
       LIMIT 8`
    )
    .all() as Array<{ corridor: string; shipments: number; revenueUgx: number; directCostsUgx: number }>;

  const routeStats = routeProfitability.map((r) => ({
    ...r,
    grossProfitUgx: r.revenueUgx - r.directCostsUgx,
    marginPct: r.revenueUgx > 0 ? Number((((r.revenueUgx - r.directCostsUgx) / r.revenueUgx) * 100).toFixed(1)) : 0,
  }));

  // Monthly revenue & cost series
  const monthlyRevenue = db
    .prepare(
      `SELECT substr(invoiceDate, 1, 7) as month,
              COALESCE(SUM(convertedTotalUgx - (creditNotesTotal * exchangeRate)), 0) as billedUgx,
              COALESCE(SUM(paidAmount * exchangeRate), 0) as collectedUgx
       FROM customer_invoices
       WHERE status != 'CANCELLED'
       GROUP BY substr(invoiceDate, 1, 7)
       ORDER BY month ASC
       LIMIT 12`
    )
    .all();

  // Transporter performance scorecard
  const transporterScorecard = db
    .prepare(
      `SELECT t.id, t.businessName, t.verificationStatus, t.rating, t.completedJobsCount, t.onTimeJobsCount,
              (SELECT COUNT(*) FROM transporter_assignments ta WHERE ta.transporterId = t.id) as activeAssignments,
              (SELECT COALESCE(SUM(ti.balanceDue * ti.exchangeRate), 0) FROM transporter_invoices ti WHERE ti.transporterId = t.id AND ti.status IN ('PENDING_APPROVAL','APPROVED','PARTIALLY_PAID')) as payableDueUgx
       FROM transporters t
       WHERE t.isActive = 1
       ORDER BY t.rating DESC, t.completedJobsCount DESC
       LIMIT 10`
    )
    .all();

  // Customer payment performance
  const customerPerformance = db
    .prepare(
      `SELECT c.id, c.companyName,
              (SELECT COUNT(*) FROM shipments s WHERE s.customerId = c.id) as shipmentCount,
              COALESCE((SELECT SUM(ci.convertedTotalUgx) FROM customer_invoices ci WHERE ci.customerId = c.id AND ci.status != 'CANCELLED'), 0) as totalBilledUgx,
              COALESCE((SELECT SUM(ci.paidAmount * ci.exchangeRate) FROM customer_invoices ci WHERE ci.customerId = c.id AND ci.status != 'CANCELLED'), 0) as totalPaidUgx,
              COALESCE((SELECT SUM(ci.balanceDue * ci.exchangeRate) FROM customer_invoices ci WHERE ci.customerId = c.id AND ci.status IN ('ISSUED','PARTIALLY_PAID','DISPUTED')), 0) as balanceDueUgx
       FROM customers c
       WHERE c.isActive = 1
       ORDER BY totalBilledUgx DESC
       LIMIT 10`
    )
    .all();

  const recentShipments = db
    .prepare(
      `SELECT s.id, s.trackingNumber, s.shipmentNumber, s.shipmentMode, s.originCity, s.originCountry,
              s.destCity, s.destCountry, s.status, s.agreedCustomerRevenue, s.currency, s.convertedRevenueUgx,
              s.bookingDate, s.deliveryDeadline, c.companyName as customerName,
              (SELECT COUNT(*) FROM shipment_legs l WHERE l.shipmentId = s.id) as legCount
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       ORDER BY s.createdAt DESC
       LIMIT 8`
    )
    .all();

  const recentActivity = db
    .prepare(
      `SELECT te.id, te.shipmentId, te.previousStatus, te.status, te.location, te.notes, te.recordedAt,
              s.trackingNumber, s.shipmentNumber, u.name as recordedByName
       FROM tracking_events te
       JOIN shipments s ON s.id = te.shipmentId
       LEFT JOIN users u ON u.id = te.recordedById
       ORDER BY te.recordedAt DESC
       LIMIT 10`
    )
    .all();

  const upcomingDeliveries = db
    .prepare(
      `SELECT s.id, s.trackingNumber, s.shipmentNumber, s.originCity, s.destCity, s.status, s.deliveryDeadline,
              c.companyName as customerName, t.businessName as transporterName, d.name as driverName
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       LEFT JOIN transporters t ON t.id = s.transporterId
       LEFT JOIN drivers d ON d.id = s.driverId
       WHERE s.deliveryDeadline IS NOT NULL AND s.status NOT IN ('DELIVERED','CANCELLED')
       ORDER BY s.deliveryDeadline ASC
       LIMIT 8`
    )
    .all();

  const delayedAlerts = db
    .prepare(
      `SELECT s.id, s.trackingNumber, s.shipmentNumber, s.originCity, s.destCity, s.status, s.deliveryDeadline,
              c.companyName as customerName,
              (SELECT te.notes FROM tracking_events te WHERE te.shipmentId = s.id ORDER BY te.recordedAt DESC LIMIT 1) as latestNote
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       WHERE (s.status IN ('DELAYED','EXCEPTION_REPORTED') OR (s.deliveryDeadline IS NOT NULL AND date(s.deliveryDeadline) < date('now') AND s.status NOT IN ('DELIVERED','CANCELLED')))
       ORDER BY s.updatedAt DESC
       LIMIT 8`
    )
    .all();

  const activeMapPoints = db
    .prepare(
      `SELECT s.id, s.trackingNumber, s.originCity, s.destCity, s.status, s.vehicleReg,
              COALESCE((SELECT gl.latitude FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
                       (SELECT te.latitude FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as lat,
              COALESCE((SELECT gl.longitude FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
                       (SELECT te.longitude FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as lng,
              CASE WHEN EXISTS (SELECT 1 FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED'))) THEN 'GPS'
                   WHEN EXISTS (SELECT 1 FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL) THEN 'MILESTONE'
                   ELSE 'ROUTE' END as locationSource,
              COALESCE((SELECT gl.recordedAt FROM gps_locations gl WHERE gl.shipmentId = s.id AND gl.consentVerified = 1 AND EXISTS (SELECT 1 FROM shipment_legs sl WHERE sl.id = gl.shipmentLegId AND sl.gpsSharingConsent = 1 AND sl.status IN ('ASSIGNED','COLLECTED','IN_TRANSIT','DELAYED')) ORDER BY gl.recordedAt DESC LIMIT 1),
                       (SELECT te.recordedAt FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 AND te.latitude IS NOT NULL AND te.longitude IS NOT NULL ORDER BY te.recordedAt DESC LIMIT 1)) as locationUpdatedAt,
              COALESCE((SELECT te.location FROM tracking_events te WHERE te.shipmentId = s.id AND te.isPublic = 1 ORDER BY te.recordedAt DESC LIMIT 1), s.destCity) as lastLocation
       FROM shipments s
       WHERE s.status NOT IN ('DELIVERED','CANCELLED')`
    )
    .all();

  const customersCount = (db.prepare(`SELECT COUNT(*) as c FROM customers WHERE isActive = 1`).get() as { c: number }).c;
  const transportersCount = (db.prepare(`SELECT COUNT(*) as c FROM transporters WHERE isActive = 1`).get() as { c: number }).c;
  const clearingAgentsCount = (db.prepare(`SELECT COUNT(*) as c FROM clearing_agents WHERE isActive = 1`).get() as { c: number }).c;
  const invoicesCount = (db.prepare(`SELECT COUNT(*) as c FROM customer_invoices WHERE status != 'CANCELLED'`).get() as { c: number }).c;
  const routesCount = (db.prepare(`SELECT COUNT(*) as c FROM routes WHERE isActive = 1`).get() as { c: number }).c;
  const companyRow = db
    .prepare(`SELECT companyName, logoUrl, address, phone, email, registrationNo, tin, paymentInstructions FROM company_settings WHERE id = 'default'`)
    .get() as
    | {
        companyName?: string | null;
        logoUrl?: string | null;
        address?: string | null;
        phone?: string | null;
        email?: string | null;
        registrationNo?: string | null;
        tin?: string | null;
        paymentInstructions?: string | null;
      }
    | undefined;

  const hasContact = Boolean(companyRow?.phone?.trim() && companyRow?.email?.trim() && companyRow?.address?.trim());
  const hasLegalIds = Boolean(companyRow?.tin?.trim() || companyRow?.registrationNo?.trim());
  const hasPaymentInstructions = Boolean(companyRow?.paymentInstructions?.trim());
  const hasLogo = Boolean(companyRow?.logoUrl?.trim());
  const companyReady = hasContact && (hasLegalIds || hasPaymentInstructions);

  res.json({
    summary: {
      totalShipments,
      activeShipments,
      awaitingCollection,
      pendingBookings,
      inTransit,
      customsPending,
      delayedShipments,
      completedShipments,
      deliveredShipments: completedShipments,
      registeredCustomers: customersCount,
      pendingQuotations,
      outstandingInvoicesCount: ar.outstandingInvoicesCount || 0,
      outstandingInvoicesAmountUgx: ar.customerReceivablesUgx,
      openRfqs,
      verifiedTransporters,
      pendingVerificationTransporters,
      totalBilledUgx: ar.totalBilledUgx,
      totalCollectedUgx: ar.totalCollectedUgx,
      customerReceivablesUgx: ar.customerReceivablesUgx,
      transporterPayablesDueUgx: ap.transporterPayablesDueUgx,
      otherPayablesDueUgx: expTotals.otherPayablesDueUgx,
      totalLiabilitiesDueUgx: ap.transporterPayablesDueUgx + expTotals.otherPayablesDueUgx,
      totalAccruedCostsUgx,
      grossContributionUgx,
      grossMarginPct,
      avgDeliveryDays: deliveryTiming.avgDays != null ? Number(deliveryTiming.avgDays.toFixed(1)) : null,
      onTimeRatePct:
        deliveryTiming.deadlineEvaluated > 0
          ? Math.round(((deliveryTiming.onTimeCount || 0) / deliveryTiming.deadlineEvaluated) * 100)
          : null,
      avgCustomsClearanceHours: customsTiming.avgHours != null ? Number(customsTiming.avgHours.toFixed(1)) : null,
    },
    startupProgress: {
      customersCount,
      transportersCount,
      verifiedTransportersCount: verifiedTransporters,
      clearingAgentsCount,
      invoicesCount,
      routesCount,
      companyProfile: {
        hasLogo,
        hasContact,
        hasLegalIds,
        hasPaymentInstructions,
        companyReady,
      },
    },
    routeStats,
    monthlyRevenue,
    transporterScorecard,
    customerPerformance,
    recentShipments,
    recentActivity,
    upcomingDeliveries,
    delayedAlerts,
    activeMapPoints,
  });
});

// ── REPORTS & AUDIT LOGS ─────────────────────────────────────────────────────
router.get('/reports/summary', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'FINANCE', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const { from, to } = req.query as { from?: string; to?: string };
  const invCond = ['1 = 1'];
  const invP: unknown[] = [];
  if (from) { invCond.push('i.invoiceDate >= ?'); invP.push(from); }
  if (to) { invCond.push('i.invoiceDate <= ?'); invP.push(`${to}T23:59:59`); }

  const customerInvoices = db
    .prepare(
      `SELECT i.*, s.trackingNumber, s.originCity, s.destCity, c.companyName as customerName
       FROM customer_invoices i
       JOIN shipments s ON s.id = i.shipmentId
       JOIN customers c ON c.id = i.customerId
       WHERE ${invCond.join(' AND ')}
       ORDER BY i.invoiceDate DESC`
    )
    .all(...invP);

  const tinvCond = ['1 = 1'];
  const tinvP: unknown[] = [];
  if (from) { tinvCond.push('ti.invoiceDate >= ?'); tinvP.push(from); }
  if (to) { tinvCond.push('ti.invoiceDate <= ?'); tinvP.push(`${to}T23:59:59`); }

  const transporterInvoices = db
    .prepare(
      `SELECT ti.*, t.businessName as transporterName, s.trackingNumber
       FROM transporter_invoices ti
       JOIN transporters t ON t.id = ti.transporterId
       JOIN shipments s ON s.id = ti.shipmentId
       WHERE ${tinvCond.join(' AND ')}
       ORDER BY ti.invoiceDate DESC`
    )
    .all(...tinvP);

  const expCond = ['1 = 1'];
  const expP: unknown[] = [];
  if (from) { expCond.push('e.expenseDate >= ?'); expP.push(from); }
  if (to) { expCond.push('e.expenseDate <= ?'); expP.push(`${to}T23:59:59`); }

  const expenses = db
    .prepare(
      `SELECT e.*, s.trackingNumber, ca.companyName as clearingAgentName
       FROM shipment_expenses e
       JOIN shipments s ON s.id = e.shipmentId
       LEFT JOIN clearing_agents ca ON ca.id = e.clearingAgentId
       WHERE ${expCond.join(' AND ')}
       ORDER BY e.expenseDate DESC`
    )
    .all(...expP);

  const shpCond = ['1 = 1'];
  const shpP: unknown[] = [];
  if (from) { shpCond.push('s.bookingDate >= ?'); shpP.push(from); }
  if (to) { shpCond.push('s.bookingDate <= ?'); shpP.push(`${to}T23:59:59`); }

  const shipmentsByStatus = db
    .prepare(
      `SELECT s.status, COUNT(*) as count
       FROM shipments s
       WHERE ${shpCond.join(' AND ')}
       GROUP BY s.status
       ORDER BY count DESC`
    )
    .all(...shpP);

  const delayedShipments = db
    .prepare(
      `SELECT s.id, s.shipmentNumber, s.trackingNumber, s.originCity, s.destCity, s.status, s.deliveryDeadline, c.companyName as customerName
       FROM shipments s
       JOIN customers c ON c.id = s.customerId
       WHERE (s.status IN ('DELAYED','EXCEPTION_REPORTED') OR (s.deliveryDeadline IS NOT NULL AND date(s.deliveryDeadline) < date('now') AND s.status NOT IN ('DELIVERED','CANCELLED')))
       ORDER BY s.updatedAt DESC`
    )
    .all();

  const shipmentsByCustomer = db
    .prepare(
      `SELECT c.id, c.customerCode, c.companyName, COUNT(s.id) as shipmentCount,
              SUM(CASE WHEN s.status = 'DELIVERED' THEN 1 ELSE 0 END) as deliveredCount,
              COALESCE(SUM(s.convertedRevenueUgx), 0) as agreedRevenueUgx
       FROM customers c
       LEFT JOIN shipments s ON s.customerId = c.id
       WHERE c.isActive = 1
       GROUP BY c.id
       ORDER BY shipmentCount DESC, c.companyName ASC`
    )
    .all();

  res.json({ customerInvoices, transporterInvoices, expenses, shipmentsByStatus, delayedShipments, shipmentsByCustomer });
});

router.get('/audit-logs', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT a.*, u.name as userName, u.email as userEmail, u.role as userRole
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.userId
       ORDER BY a.createdAt DESC
       LIMIT 200`
    )
    .all();
  res.json({ data: rows });
});

export default router;
