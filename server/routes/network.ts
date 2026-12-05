import { Router, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import {
  CURRENCIES,
  TRANSPORTER_DOC_TYPES,
  TRANSPORTER_DOCS_DIR,
  USER_ROLES,
  VEHICLE_TYPES,
  VERIFICATION_STATUSES,
  type UserRole,
} from '../config.ts';
import { db, generateNextCustomerCode, newId } from '../db.ts';
import { authenticate, authorize, uploadLimiter, type AuthedRequest } from '../middleware/auth.ts';
import {
  SUPABASE_BUCKETS,
  createSupabaseAuthUserIfConfigured,
  downloadFromSupabaseBucket,
  mirrorRowToSupabase,
  updateSupabaseAuthUserIfConfigured,
  uploadToSupabaseBucket,
} from '../supabase.ts';
import { dispatchNotification } from '../utils/notifications.ts';
import {
  getClientIp,
  hashPassword,
  logAudit,
  validatePasswordStrength,
  verifyFileMagicBytes,
} from '../utils/security.ts';

const router = Router();

const trnDocStorage = multer.diskStorage({
  destination: TRANSPORTER_DOCS_DIR,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
    cb(null, `trndoc-${newId()}${ext}`);
  },
});
const uploadTrnDoc = multer({ storage: trnDocStorage, limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

// ── CUSTOMERS ────────────────────────────────────────────────────────────────
const customerSchema = z.object({
  companyName: z.string().trim().min(2).max(160),
  contactPerson: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal('')),
  tin: z.string().trim().max(60).optional().nullable(),
  registrationNo: z.string().trim().max(80).optional().nullable(),
  address: z.string().trim().max(240).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  country: z.string().trim().max(80).default('Uganda'),
  billingCurrency: z.enum(CURRENCIES).default('UGX'),
  paymentTermsDays: z.coerce.number().int().min(0).max(180).default(14),
  notes: z.string().trim().max(500).optional().nullable(),
});


router.get('/customers', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CUSTOMER'), (req: AuthedRequest, res: Response) => {
  const { search } = req.query as { search?: string };
  const conditions = ['c.isActive = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'CUSTOMER') {
    if (!req.user!.customerId) {
      res.json({ data: [] });
      return;
    }
    conditions.push('c.id = ?');
    params.push(req.user!.customerId);
  }
  if (search) {
    conditions.push('(c.companyName LIKE ? OR c.customerCode LIKE ? OR c.contactPerson LIKE ? OR c.city LIKE ? OR c.email LIKE ? OR c.phone LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }

  const rows = db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM shipments s WHERE s.customerId = c.id) as shipmentCount,
              (SELECT COUNT(*) FROM customer_quotations q WHERE q.customerId = c.id) as quotationCount,
              (SELECT COUNT(*) FROM customer_invoices ci WHERE ci.customerId = c.id AND ci.status != 'CANCELLED') as invoiceCount,
              (SELECT COALESCE(SUM(ci.balanceDue * ci.exchangeRate), 0) FROM customer_invoices ci WHERE ci.customerId = c.id AND ci.status IN ('ISSUED','PARTIALLY_PAID','DISPUTED')) as outstandingUgx
       FROM customers c
       WHERE ${conditions.join(' AND ')}
       ORDER BY c.companyName ASC`
    )
    .all(...params);

  res.json({ data: rows });
});

router.get('/customers/:id', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CUSTOMER'), (req: AuthedRequest, res: Response) => {
  if (req.user!.role === 'CUSTOMER' && req.user!.customerId !== req.params.id) {
    res.status(403).json({ message: 'You may only view your own customer profile.' });
    return;
  }
  const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id) as Record<string, unknown> | undefined;
  if (!customer) {
    res.status(404).json({ message: 'Customer not found' });
    return;
  }

  const shipments = db
    .prepare(
      `SELECT id, shipmentNumber, trackingNumber, shipmentMode, originCity, originCountry, destCity, destCountry,
              cargoDescription, status, bookingDate, deliveryDeadline, actualDelivery, agreedCustomerRevenue, currency
       FROM shipments WHERE customerId = ? ORDER BY createdAt DESC LIMIT 100`
    )
    .all(req.params.id);

  const quotations = db
    .prepare(
      `SELECT id, quoteNumber, shipmentMode, originCity, destCity, cargoDescription, totalAmount, currency, status, validUntil, createdAt
       FROM customer_quotations WHERE customerId = ? ORDER BY createdAt DESC LIMIT 100`
    )
    .all(req.params.id);

  const invoices = db
    .prepare(
      `SELECT ci.id, ci.invoiceNumber, ci.shipmentId, s.trackingNumber, ci.totalAmount, ci.paidAmount, ci.balanceDue, ci.currency, ci.status, ci.invoiceDate, ci.dueDate
       FROM customer_invoices ci
       LEFT JOIN shipments s ON s.id = ci.shipmentId
       WHERE ci.customerId = ? ORDER BY ci.invoiceDate DESC LIMIT 100`
    )
    .all(req.params.id);

  res.json({ customer, shipments, quotations, invoices });
});

router.post('/customers', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const parsed = customerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid customer data', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const cleanEmail = d.email?.trim() || null;
  const cleanPhone = d.phone?.trim() || null;

  if (cleanEmail) {
    const dupEmail = db
      .prepare('SELECT id, companyName FROM customers WHERE isActive = 1 AND LOWER(email) = LOWER(?)')
      .get(cleanEmail) as { id: string; companyName: string } | undefined;
    if (dupEmail) {
      res.status(409).json({ message: `A customer with email "${cleanEmail}" already exists (${dupEmail.companyName}).` });
      return;
    }
  }
  if (cleanPhone) {
    const dupCompanyPhone = db
      .prepare('SELECT id, companyName FROM customers WHERE isActive = 1 AND LOWER(companyName) = LOWER(?) AND phone = ?')
      .get(d.companyName, cleanPhone) as { id: string; companyName: string } | undefined;
    if (dupCompanyPhone) {
      res.status(409).json({ message: `Customer "${dupCompanyPhone.companyName}" with phone ${cleanPhone} is already registered.` });
      return;
    }
  }

  const id = newId();
  const customerCode = generateNextCustomerCode();
  db.prepare(`
    INSERT INTO customers (id, customerCode, companyName, contactPerson, phone, email, tin, registrationNo, address, city, country, billingCurrency, paymentTermsDays, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, customerCode, d.companyName, d.contactPerson || null, cleanPhone, cleanEmail, d.tin || null,
    d.registrationNo || null, d.address || null, d.city || null, d.country, d.billingCurrency,
    d.paymentTermsDays, d.notes || null
  );
  const created = db.prepare('SELECT * FROM customers WHERE id = ?').get(id) as Record<string, unknown>;
  void mirrorRowToSupabase('customers', created);
  logAudit({ userId: req.user!.id, action: 'CREATE_CUSTOMER', entity: 'Customer', entityId: id, ipAddress: getClientIp(req), metadata: { companyName: d.companyName, customerCode } });
  res.status(201).json(created);
});

router.put('/customers/:id', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const existing = db.prepare('SELECT id, companyName, phone, email FROM customers WHERE id = ?').get(req.params.id) as
    | { id: string; companyName: string; phone: string | null; email: string | null }
    | undefined;
  if (!existing) {
    res.status(404).json({ message: 'Customer not found' });
    return;
  }
  const parsed = customerSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid customer update', errors: parsed.error.flatten() });
    return;
  }
  const nextEmail = parsed.data.email !== undefined ? parsed.data.email?.trim() || null : existing.email;
  const nextCompany = parsed.data.companyName ?? existing.companyName;
  const nextPhone = parsed.data.phone !== undefined ? parsed.data.phone?.trim() || null : existing.phone;

  if (nextEmail) {
    const dupEmail = db
      .prepare('SELECT id, companyName FROM customers WHERE isActive = 1 AND id != ? AND LOWER(email) = LOWER(?)')
      .get(req.params.id, nextEmail) as { id: string; companyName: string } | undefined;
    if (dupEmail) {
      res.status(409).json({ message: `Another customer (${dupEmail.companyName}) already uses email "${nextEmail}".` });
      return;
    }
  }
  if (nextPhone) {
    const dupCompanyPhone = db
      .prepare('SELECT id FROM customers WHERE isActive = 1 AND id != ? AND LOWER(companyName) = LOWER(?) AND phone = ?')
      .get(req.params.id, nextCompany, nextPhone);
    if (dupCompanyPhone) {
      res.status(409).json({ message: 'Another customer record with the same name and phone already exists.' });
      return;
    }
  }

  const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    db.prepare(`UPDATE customers SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([, v]) => (v === '' ? null : v)),
      req.params.id
    );
  }
  const updated = db.prepare('SELECT * FROM customers WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('customers', updated);
  logAudit({ userId: req.user!.id, action: 'UPDATE_CUSTOMER', entity: 'Customer', entityId: req.params.id, ipAddress: getClientIp(req) });
  res.json(updated);
});

// ── INDEPENDENT TRANSPORTERS & COMPLIANCE VERIFICATION GATE ──────────────────
const transporterSchema = z.object({
  businessName: z.string().trim().min(2).max(180),
  contactPerson: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal('')),
  country: z.string().trim().max(80).default('Uganda'),
  operatingRegions: z.string().trim().max(300).optional().nullable(),
  availableRoutes: z.string().trim().max(400).optional().nullable(),
  transportServices: z.string().trim().max(300).optional().nullable(),
  vehicleTypes: z.string().trim().max(240).optional().nullable(),
  pricingNotes: z.string().trim().max(400).optional().nullable(),
  bankName: z.string().trim().max(120).optional().nullable(),
  bankAccountName: z.string().trim().max(120).optional().nullable(),
  bankAccountNo: z.string().trim().max(60).optional().nullable(),
  mobileMoneyNumber: z.string().trim().max(40).optional().nullable(),
  mobileMoneyProvider: z.enum(['MTN_MOMO', 'AIRTEL_MONEY', 'OTHER', '']).optional().nullable(),
  tin: z.string().trim().max(60).optional().nullable(),
  registrationNo: z.string().trim().max(80).optional().nullable(),
});

router.get('/transporters', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const { search, verificationStatus, includeInactive } = req.query as {
    search?: string;
    verificationStatus?: string;
    includeInactive?: string;
  };
  const conditions = includeInactive === '1' ? ['1 = 1'] : ['t.isActive = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'TRANSPORTER_ADMIN') {
    if (!req.user!.transporterId) {
      res.json({ data: [] });
      return;
    }
    conditions.push('t.id = ?');
    params.push(req.user!.transporterId);
  }
  if (verificationStatus) {
    conditions.push('t.verificationStatus = ?');
    params.push(verificationStatus);
  }
  if (search) {
    conditions.push('(t.businessName LIKE ? OR t.operatingRegions LIKE ? OR t.availableRoutes LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const rows = db
    .prepare(
      `SELECT t.*,
              (SELECT COUNT(*) FROM vehicles v WHERE v.transporterId = t.id AND v.isActive = 1) as vehicleCount,
              (SELECT COUNT(*) FROM drivers d WHERE d.transporterId = t.id AND d.isActive = 1) as driverCount,
              (SELECT COUNT(*) FROM transporter_documents td WHERE td.transporterId = t.id) as documentCount,
              (SELECT COUNT(*) FROM transporter_assignments ta WHERE ta.transporterId = t.id) as totalAssignments,
              (SELECT COALESCE(SUM(ti.balanceDue * ti.exchangeRate), 0) FROM transporter_invoices ti WHERE ti.transporterId = t.id AND ti.status IN ('PENDING_APPROVAL','APPROVED','PARTIALLY_PAID')) as payableBalanceUgx
       FROM transporters t
       WHERE ${conditions.join(' AND ')}
       ORDER BY CASE t.verificationStatus WHEN 'VERIFIED' THEN 0 WHEN 'PENDING_VERIFICATION' THEN 1 ELSE 2 END, t.businessName ASC`
    )
    .all(...params);

  res.json({ data: rows });
});

router.post('/transporters', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const parsed = transporterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid transporter details', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const id = newId();
  // Always starts as PENDING_VERIFICATION until documents & compliance are checked!
  db.prepare(`
    INSERT INTO transporters (
      id, businessName, contactPerson, phone, email, country, operatingRegions, availableRoutes,
      transportServices, vehicleTypes, pricingNotes, bankName, bankAccountName, bankAccountNo,
      mobileMoneyNumber, mobileMoneyProvider, tin, registrationNo, verificationStatus
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING_VERIFICATION')
  `).run(
    id, d.businessName, d.contactPerson || null, d.phone || null, d.email || null, d.country,
    d.operatingRegions || null, d.availableRoutes || null, d.transportServices || null, d.vehicleTypes || null,
    d.pricingNotes || null, d.bankName || null, d.bankAccountName || null, d.bankAccountNo || null,
    d.mobileMoneyNumber || null, d.mobileMoneyProvider || null, d.tin || null, d.registrationNo || null
  );
  const createdTrn = db.prepare('SELECT * FROM transporters WHERE id = ?').get(id) as Record<string, unknown>;
  void mirrorRowToSupabase('transporters', createdTrn);
  logAudit({ userId: req.user!.id, action: 'CREATE_TRANSPORTER', entity: 'Transporter', entityId: id, ipAddress: getClientIp(req), metadata: { businessName: d.businessName } });
  res.status(201).json(createdTrn);
});

router.put('/transporters/:id', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  if (req.user!.role === 'TRANSPORTER_ADMIN' && req.user!.transporterId !== req.params.id) {
    res.status(403).json({ message: 'You may only update your own transporter profile.' });
    return;
  }
  if (!db.prepare('SELECT id FROM transporters WHERE id = ?').get(req.params.id)) {
    res.status(404).json({ message: 'Transporter not found' });
    return;
  }
  const parsed = transporterSchema.extend({ isActive: z.boolean().optional() }).partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid transporter update', errors: parsed.error.flatten() });
    return;
  }
  const entries = Object.entries(parsed.data).filter(
    ([k, v]) => v !== undefined && !(k === 'isActive' && req.user!.role === 'TRANSPORTER_ADMIN')
  );
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    db.prepare(`UPDATE transporters SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([k, v]) => (k === 'isActive' ? (v ? 1 : 0) : v === '' ? null : v)),
      req.params.id
    );
  }
  const updatedTrn = db.prepare('SELECT * FROM transporters WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('transporters', updatedTrn);
  logAudit({ userId: req.user!.id, action: 'UPDATE_TRANSPORTER', entity: 'Transporter', entityId: req.params.id, ipAddress: getClientIp(req) });
  res.json(updatedTrn);
});

// PATCH /api/transporters/:id/verify — Management/Super Admin Compliance Verification Gate
router.patch('/transporters/:id/verify', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT'), (req: AuthedRequest, res: Response) => {
  if (!db.prepare('SELECT id FROM transporters WHERE id = ?').get(req.params.id)) {
    res.status(404).json({ message: 'Transporter not found' });
    return;
  }
  const parsed = z.object({
    verificationStatus: z.enum(VERIFICATION_STATUSES),
    verificationNotes: z.string().trim().max(500).optional().nullable(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid verification decision' });
    return;
  }

  const verifiedAt = parsed.data.verificationStatus === 'VERIFIED' ? new Date().toISOString() : null;
  db.prepare(`
    UPDATE transporters
    SET verificationStatus = ?, verificationNotes = ?, verifiedById = ?, verifiedAt = COALESCE(?, verifiedAt), updatedAt = datetime('now')
    WHERE id = ?
  `).run(parsed.data.verificationStatus, parsed.data.verificationNotes || null, req.user!.id, verifiedAt, req.params.id);

  const verifiedTrn = db.prepare('SELECT * FROM transporters WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('transporters', verifiedTrn);

  logAudit({ userId: req.user!.id, action: 'VERIFY_TRANSPORTER', entity: 'Transporter', entityId: req.params.id, ipAddress: getClientIp(req), metadata: parsed.data });
  dispatchNotification({
    eventType: 'TRANSPORTER_ASSIGNMENT',
    title: 'Transporter Verification Updated',
    message: `Verification status changed to ${parsed.data.verificationStatus.replace(/_/g, ' ')}.`,
    entityType: 'Transporter',
    entityId: req.params.id,
    transporterId: req.params.id,
  });

  res.json(verifiedTrn);
});

// Transporter Compliance Documents
router.get('/transporters/:id/documents', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  if (req.user!.role === 'TRANSPORTER_ADMIN' && req.user!.transporterId !== req.params.id) {
    res.status(403).json({ message: 'Access denied' });
    return;
  }
  if (!db.prepare('SELECT id FROM transporters WHERE id = ?').get(req.params.id)) {
    res.status(404).json({ message: 'Transporter not found' });
    return;
  }
  const rows = db
    .prepare('SELECT * FROM transporter_documents WHERE transporterId = ? ORDER BY createdAt DESC')
    .all(req.params.id);
  res.json({ data: rows });
});

router.post(
  '/transporters/:id/documents',
  authenticate,
  authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN'),
  uploadLimiter,
  uploadTrnDoc.single('file'),
  async (req: AuthedRequest, res: Response) => {
    if (req.user!.role === 'TRANSPORTER_ADMIN' && req.user!.transporterId !== req.params.id) {
      if (req.file) fs.unlink(req.file.path, () => {});
      res.status(403).json({ message: 'Access denied' });
      return;
    }
    if (!db.prepare('SELECT id FROM transporters WHERE id = ?').get(req.params.id)) {
      if (req.file) fs.unlink(req.file.path, () => {});
      res.status(404).json({ message: 'Transporter not found' });
      return;
    }
    if (!req.file) {
      res.status(400).json({ message: 'Please attach a PDF, JPEG, PNG, or WebP document.' });
      return;
    }
    const magic = verifyFileMagicBytes(req.file.path);
    if (!magic.valid) {
      fs.unlink(req.file.path, () => {});
      res.status(415).json({ message: 'File signature rejected. Upload a genuine PDF or image.' });
      return;
    }
    const parsed = z.object({
      docType: z.enum(TRANSPORTER_DOC_TYPES),
      title: z.string().trim().min(2).max(160),
      documentNumber: z.string().trim().max(80).optional().nullable(),
      expiryDate: z.string().optional().nullable(),
      notes: z.string().trim().max(300).optional().nullable(),
    }).safeParse(req.body);
    if (!parsed.success) {
      fs.unlink(req.file.path, () => {});
      res.status(422).json({ message: 'Invalid compliance document metadata' });
      return;
    }
    const id = newId();
    const detectedMime = magic.detectedMime || req.file.mimetype;
    const storagePath = `transporters/${req.params.id}/${req.file.filename}`;
    const uploadRes = await uploadToSupabaseBucket({
      bucket: SUPABASE_BUCKETS.transporterDocuments,
      storagePath,
      localFilePath: req.file.path,
      contentType: detectedMime,
    });

    db.prepare(`
      INSERT INTO transporter_documents (id, transporterId, docType, title, documentNumber, fileName, originalName, mimeType, sizeBytes, storageBucket, storagePath, expiryDate, notes, uploadedById)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, req.params.id, parsed.data.docType, parsed.data.title, parsed.data.documentNumber || null,
      req.file.filename, req.file.originalname, detectedMime,
      req.file.size, SUPABASE_BUCKETS.transporterDocuments, uploadRes.uploaded ? storagePath : null,
      parsed.data.expiryDate || null, parsed.data.notes || null, req.user!.id
    );
    const savedDoc = db.prepare('SELECT * FROM transporter_documents WHERE id = ?').get(id) as Record<string, unknown>;
    void mirrorRowToSupabase('transporter_documents', savedDoc);
    logAudit({ userId: req.user!.id, action: 'UPLOAD_TRANSPORTER_DOC', entity: 'TransporterDocument', entityId: id, ipAddress: getClientIp(req) });
    res.status(201).json(savedDoc);
  }
);

router.get('/transporters/:id/documents/:docId/file', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN'), async (req: AuthedRequest, res: Response) => {
  if (req.user!.role === 'TRANSPORTER_ADMIN' && req.user!.transporterId !== req.params.id) {
    res.status(403).json({ message: 'Access denied' });
    return;
  }
  const doc = db
    .prepare('SELECT * FROM transporter_documents WHERE id = ? AND transporterId = ?')
    .get(req.params.docId, req.params.id) as { fileName: string; mimeType: string; originalName: string; storageBucket?: string | null; storagePath?: string | null } | undefined;
  if (!doc) {
    res.status(404).json({ message: 'Document not found' });
    return;
  }
  res.setHeader('Content-Type', doc.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', `inline; filename="${doc.originalName.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
  const safeName = path.basename(doc.fileName);
  const fullPath = path.resolve(TRANSPORTER_DOCS_DIR, safeName);
  const rel = path.relative(TRANSPORTER_DOCS_DIR, fullPath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    res.status(404).json({ message: 'Document not found' });
    return;
  }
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

// ── CLEARING AGENTS ──────────────────────────────────────────────────────────
const clearingAgentSchema = z.object({
  companyName: z.string().trim().min(2).max(160),
  contactPerson: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().email().optional().nullable().or(z.literal('')),
  country: z.string().trim().max(80).default('Uganda'),
  borderPosts: z.string().trim().max(240).optional().nullable(),
  portsAirports: z.string().trim().max(240).optional().nullable(),
  licenceNumber: z.string().trim().max(80).optional().nullable(),
  licenceExpiry: z.string().optional().nullable(),
  bankPaymentDetails: z.string().trim().max(400).optional().nullable(),
});

router.get('/clearing-agents', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT'), (req: AuthedRequest, res: Response) => {
  const conditions = ['isActive = 1'];
  const params: unknown[] = [];
  if (req.user!.role === 'CLEARING_AGENT' && req.user!.clearingAgentId) {
    conditions.push('id = ?');
    params.push(req.user!.clearingAgentId);
  }
  const rows = db
    .prepare(
      `SELECT ca.*,
              (SELECT COUNT(*) FROM customs_cases cc WHERE cc.clearingAgentId = ca.id) as totalCases,
              (SELECT COUNT(*) FROM customs_cases cc WHERE cc.clearingAgentId = ca.id AND cc.status != 'CLEARED') as activeCases
       FROM clearing_agents ca
       WHERE ${conditions.join(' AND ')}
       ORDER BY ca.companyName ASC`
    )
    .all(...params);
  res.json({ data: rows });
});

router.post('/clearing-agents', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const parsed = clearingAgentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid clearing agent details', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const id = newId();
  db.prepare(`
    INSERT INTO clearing_agents (id, companyName, contactPerson, phone, email, country, borderPosts, portsAirports, licenceNumber, licenceExpiry, bankPaymentDetails)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, d.companyName, d.contactPerson || null, d.phone || null, d.email || null, d.country,
    d.borderPosts || null, d.portsAirports || null, d.licenceNumber || null, d.licenceExpiry || null,
    d.bankPaymentDetails || null
  );
  const createdAgent = db.prepare('SELECT * FROM clearing_agents WHERE id = ?').get(id) as Record<string, unknown>;
  void mirrorRowToSupabase('clearing_agents', createdAgent);
  logAudit({ userId: req.user!.id, action: 'CREATE_CLEARING_AGENT', entity: 'ClearingAgent', entityId: id, ipAddress: getClientIp(req) });
  res.status(201).json(createdAgent);
});

router.put('/clearing-agents/:id', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'CLEARING_AGENT'), (req: AuthedRequest, res: Response) => {
  if (req.user!.role === 'CLEARING_AGENT' && req.user!.clearingAgentId !== req.params.id) {
    res.status(403).json({ message: 'You may only update your own clearing agency profile.' });
    return;
  }
  if (!db.prepare('SELECT id FROM clearing_agents WHERE id = ?').get(req.params.id)) {
    res.status(404).json({ message: 'Clearing agency not found' });
    return;
  }
  const parsed = clearingAgentSchema.extend({ isActive: z.boolean().optional() }).partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid clearing agency update', errors: parsed.error.flatten() });
    return;
  }
  const entries = Object.entries(parsed.data).filter(
    ([k, v]) => v !== undefined && !(k === 'isActive' && req.user!.role === 'CLEARING_AGENT')
  );
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    db.prepare(`UPDATE clearing_agents SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...entries.map(([k, v]) => (k === 'isActive' ? (v ? 1 : 0) : v === '' ? null : v)),
      req.params.id
    );
  }
  const updatedAgent = db.prepare('SELECT * FROM clearing_agents WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('clearing_agents', updatedAgent);
  logAudit({ userId: req.user!.id, action: 'UPDATE_CLEARING_AGENT', entity: 'ClearingAgent', entityId: req.params.id, ipAddress: getClientIp(req) });
  res.json(updatedAgent);
});

// ── TRANSPORTER-OWNED VEHICLES (Strictly owned by independent transporters) ──
const vehicleSchema = z.object({
  transporterId: z.string().min(1),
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
});

router.get('/vehicles', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN', 'DRIVER'), (req: AuthedRequest, res: Response) => {
  const { transporterId, search } = req.query as { transporterId?: string; search?: string };
  const conditions = ['v.isActive = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'TRANSPORTER_ADMIN') {
    conditions.push('v.transporterId = ?');
    params.push(req.user!.transporterId || '');
  } else if (transporterId) {
    conditions.push('v.transporterId = ?');
    params.push(transporterId);
  }
  if (search) {
    conditions.push('(v.registrationNo LIKE ? OR t.businessName LIKE ?)');
    params.push(`%${search}%`, `%${search}%`);
  }

  const rows = db
    .prepare(
      `SELECT v.*, t.businessName as transporterName, t.verificationStatus as transporterVerificationStatus
       FROM vehicles v
       JOIN transporters t ON t.id = v.transporterId
       WHERE ${conditions.join(' AND ')}
       ORDER BY v.registrationNo ASC`
    )
    .all(...params);
  res.json({ data: rows });
});

router.post('/vehicles', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const payload = {
    ...req.body,
    transporterId: req.user!.role === 'TRANSPORTER_ADMIN' ? req.user!.transporterId : req.body.transporterId,
  };
  const parsed = vehicleSchema.safeParse(payload);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid vehicle details — every vehicle must belong to a registered transporter.', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (!db.prepare('SELECT id FROM transporters WHERE id = ?').get(d.transporterId)) {
    res.status(404).json({ message: 'Selected transporter does not exist.' });
    return;
  }
  const id = newId();
  try {
    db.prepare(`
      INSERT INTO vehicles (id, transporterId, registrationNo, type, capacityTonnes, bodyType, make, model, year, insuranceExpiry, fitnessExpiry, comesaPermitExpiry, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, d.transporterId, d.registrationNo.toUpperCase(), d.type, d.capacityTonnes, d.bodyType || null,
      d.make || null, d.model || null, d.year || null, d.insuranceExpiry || null, d.fitnessExpiry || null,
      d.comesaPermitExpiry || null, d.status
    );
    const createdVehicle = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(id) as Record<string, unknown>;
    void mirrorRowToSupabase('vehicles', createdVehicle);
    logAudit({ userId: req.user!.id, action: 'CREATE_VEHICLE', entity: 'Vehicle', entityId: id, ipAddress: getClientIp(req), metadata: { registrationNo: d.registrationNo, transporterId: d.transporterId } });
    res.status(201).json(createdVehicle);
  } catch {
    res.status(409).json({ message: 'A vehicle with this registration number is already registered.' });
  }
});

router.put('/vehicles/:id', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const existing = db.prepare('SELECT id, transporterId FROM vehicles WHERE id = ?').get(req.params.id) as
    | { id: string; transporterId: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ message: 'Vehicle not found' });
    return;
  }
  if (req.user!.role === 'TRANSPORTER_ADMIN' && req.user!.transporterId !== existing.transporterId) {
    res.status(403).json({ message: 'You may only update your own vehicles.' });
    return;
  }
  const parsed = vehicleSchema
    .omit({ transporterId: true })
    .extend({ isActive: z.boolean().optional() })
    .partial()
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid vehicle update', errors: parsed.error.flatten() });
    return;
  }
  const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    try {
      db.prepare(`UPDATE vehicles SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
        ...entries.map(([k, v]) => (k === 'isActive' ? (v ? 1 : 0) : k === 'registrationNo' && typeof v === 'string' ? v.toUpperCase() : v === '' ? null : v)),
        req.params.id
      );
    } catch {
      res.status(409).json({ message: 'A vehicle with this registration number is already registered.' });
      return;
    }
  }
  const updated = db.prepare('SELECT * FROM vehicles WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('vehicles', updated);
  logAudit({ userId: req.user!.id, action: 'UPDATE_VEHICLE', entity: 'Vehicle', entityId: req.params.id, ipAddress: getClientIp(req) });
  res.json(updated);
});

// ── TRANSPORTER-EMPLOYED DRIVERS ─────────────────────────────────────────────
const driverSchema = z.object({
  transporterId: z.string().min(1),
  vehicleId: z.string().optional().nullable(),
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().min(7).max(30),
  licenseNo: z.string().trim().min(3).max(60),
  licenseClass: z.string().trim().max(40).optional().nullable(),
  licenseExpiry: z.string().optional().nullable(),
  nationalIdOrPassport: z.string().trim().max(60).optional().nullable(),
  country: z.string().trim().max(80).default('Uganda'),
  emergencyContact: z.string().trim().max(80).optional().nullable(),
  status: z.enum(['AVAILABLE', 'ON_TRIP', 'OFF_DUTY', 'INACTIVE']).default('AVAILABLE'),
});

router.get('/drivers', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const { transporterId, search, includeInactive } = req.query as {
    transporterId?: string;
    search?: string;
    includeInactive?: string;
  };
  const conditions = includeInactive === '1' ? ['1 = 1'] : ['d.isActive = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'TRANSPORTER_ADMIN') {
    conditions.push('d.transporterId = ?');
    params.push(req.user!.transporterId || '');
  } else if (transporterId) {
    conditions.push('d.transporterId = ?');
    params.push(transporterId);
  }
  if (search) {
    conditions.push('(d.name LIKE ? OR d.phone LIKE ? OR d.licenseNo LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const rows = db
    .prepare(
      `SELECT d.*, t.businessName as transporterName,
              v.registrationNo as vehicleReg, v.type as vehicleType,
              (SELECT COUNT(*) FROM shipment_legs l WHERE l.driverId = d.id) as assignedLegsCount,
              (SELECT s.trackingNumber
               FROM shipment_legs l
               JOIN shipments s ON s.id = l.shipmentId
               WHERE l.driverId = d.id AND l.status IN ('ASSIGNED', 'COLLECTED', 'IN_TRANSIT', 'DELAYED')
               ORDER BY l.updatedAt DESC LIMIT 1) as currentTrackingNumber
       FROM drivers d
       JOIN transporters t ON t.id = d.transporterId
       LEFT JOIN vehicles v ON v.id = d.vehicleId
       WHERE ${conditions.join(' AND ')}
       ORDER BY d.name ASC`
    )
    .all(...params);
  res.json({ data: rows });
});

router.post('/drivers', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const payload = {
    ...req.body,
    transporterId: req.user!.role === 'TRANSPORTER_ADMIN' ? req.user!.transporterId : req.body.transporterId,
  };
  const parsed = driverSchema.safeParse(payload);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid driver details — every driver must be linked to an independent transporter.', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (!db.prepare('SELECT id FROM transporters WHERE id = ?').get(d.transporterId)) {
    res.status(404).json({ message: 'Selected transporter does not exist.' });
    return;
  }
  if (d.vehicleId) {
    const veh = db.prepare('SELECT id, transporterId FROM vehicles WHERE id = ?').get(d.vehicleId) as
      | { id: string; transporterId: string }
      | undefined;
    if (!veh || veh.transporterId !== d.transporterId) {
      res.status(400).json({ message: 'Assigned vehicle must belong to the selected transporter.' });
      return;
    }
  }
  const id = newId();
  try {
    db.prepare(`
      INSERT INTO drivers (id, transporterId, vehicleId, name, phone, licenseNo, licenseClass, licenseExpiry, nationalIdOrPassport, country, emergencyContact, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, d.transporterId, d.vehicleId || null, d.name, d.phone, d.licenseNo, d.licenseClass || null, d.licenseExpiry || null,
      d.nationalIdOrPassport || null, d.country, d.emergencyContact || null, d.status
    );
    const createdDriver = db.prepare('SELECT * FROM drivers WHERE id = ?').get(id) as Record<string, unknown>;
    void mirrorRowToSupabase('drivers', createdDriver);
    logAudit({ userId: req.user!.id, action: 'CREATE_DRIVER', entity: 'Driver', entityId: id, ipAddress: getClientIp(req), metadata: { name: d.name, transporterId: d.transporterId } });
    res.status(201).json(createdDriver);
  } catch {
    res.status(409).json({ message: 'A driver with this phone or driving permit number already exists.' });
  }
});

router.put('/drivers/:id', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'TRANSPORTER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const existing = db.prepare('SELECT id, transporterId FROM drivers WHERE id = ?').get(req.params.id) as
    | { id: string; transporterId: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ message: 'Driver not found' });
    return;
  }
  if (req.user!.role === 'TRANSPORTER_ADMIN' && req.user!.transporterId !== existing.transporterId) {
    res.status(403).json({ message: 'You may only update drivers belonging to your transporter company.' });
    return;
  }
  const parsed = driverSchema
    .omit({ transporterId: true })
    .extend({ isActive: z.boolean().optional() })
    .partial()
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid driver update', errors: parsed.error.flatten() });
    return;
  }
  if (parsed.data.vehicleId) {
    const veh = db.prepare('SELECT id, transporterId FROM vehicles WHERE id = ?').get(parsed.data.vehicleId) as
      | { id: string; transporterId: string }
      | undefined;
    if (!veh || veh.transporterId !== existing.transporterId) {
      res.status(400).json({ message: 'Assigned vehicle must belong to the driver’s transporter.' });
      return;
    }
  }
  const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    try {
      db.prepare(`UPDATE drivers SET ${sets}, updatedAt = datetime('now') WHERE id = ?`).run(
        ...entries.map(([k, v]) => (k === 'isActive' ? (v ? 1 : 0) : v === '' ? null : v)),
        req.params.id
      );
    } catch {
      res.status(409).json({ message: 'A driver with this phone or licence number already exists.' });
      return;
    }
  }
  const updatedDriver = db.prepare('SELECT * FROM drivers WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('drivers', updatedDriver);
  logAudit({ userId: req.user!.id, action: 'UPDATE_DRIVER', entity: 'Driver', entityId: req.params.id, ipAddress: getClientIp(req) });
  res.json(updatedDriver);
});

// ── ROUTES, GOODS TYPES & FREIGHT RATES ──────────────────────────────────────
router.get('/routes', authenticate, (_req: AuthedRequest, res: Response) => {
  res.json({ data: db.prepare('SELECT * FROM routes WHERE isActive = 1 ORDER BY isCrossBorder DESC, name ASC').all() });
});

router.post('/routes', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(160),
    originCity: z.string().trim().min(2).max(100),
    originCountry: z.string().trim().min(2).max(80).default('Uganda'),
    originPortAirport: z.string().trim().max(140).optional().nullable(),
    transitCountries: z.string().trim().max(180).optional().nullable(),
    borderPosts: z.string().trim().max(180).optional().nullable(),
    destCity: z.string().trim().min(2).max(100),
    destCountry: z.string().trim().min(2).max(80).default('Uganda'),
    destPortAirport: z.string().trim().max(140).optional().nullable(),
    defaultMode: z.enum(['ROAD', 'SEA', 'AIR', 'MULTIMODAL']).default('ROAD'),
    distanceKm: z.coerce.number().positive().optional().nullable(),
    estimatedDays: z.coerce.number().int().positive().optional().nullable(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid route data', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const id = newId();
  const isCrossBorder = d.originCountry.toLowerCase() !== d.destCountry.toLowerCase() ? 1 : 0;
  db.prepare(`
    INSERT INTO routes (id, name, originCity, originCountry, originPortAirport, transitCountries, borderPosts, destCity, destCountry, destPortAirport, defaultMode, distanceKm, estimatedDays, isCrossBorder)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id, d.name, d.originCity, d.originCountry, d.originPortAirport || null, d.transitCountries || null,
    d.borderPosts || null, d.destCity, d.destCountry, d.destPortAirport || null, d.defaultMode,
    d.distanceKm ?? null, d.estimatedDays ?? null, isCrossBorder
  );
  const createdRoute = db.prepare('SELECT * FROM routes WHERE id = ?').get(id) as Record<string, unknown>;
  void mirrorRowToSupabase('routes', createdRoute);
  res.status(201).json(createdRoute);
});

router.get('/goods', authenticate, (_req: AuthedRequest, res: Response) => {
  res.json({ data: db.prepare('SELECT * FROM goods_types ORDER BY name ASC').all() });
});

router.get('/rates', authenticate, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT fr.*, r.name as routeName, r.originCity, r.originCountry, r.destCity, r.destCountry
       FROM freight_rates fr
       JOIN routes r ON r.id = fr.routeId
       WHERE fr.isActive = 1
       ORDER BY r.name ASC`
    )
    .all();
  res.json({ data: rows });
});

router.post('/rates', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    routeId: z.string().min(1),
    transportMode: z.enum(['ROAD', 'SEA', 'AIR', 'MULTIMODAL']).default('ROAD'),
    vehicleType: z.string().optional().nullable(),
    pricingModel: z.enum(['FLAT', 'PER_TONNE', 'PER_KG', 'PER_CBM']).default('FLAT'),
    rateAmount: z.coerce.number().positive(),
    currency: z.enum(CURRENCIES).default('UGX'),
    notes: z.string().trim().max(300).optional().nullable(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid freight rate', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (!db.prepare('SELECT id FROM routes WHERE id = ?').get(d.routeId)) {
    res.status(404).json({ message: 'Selected route does not exist.' });
    return;
  }
  const id = newId();
  db.prepare(`
    INSERT INTO freight_rates (id, routeId, transportMode, vehicleType, pricingModel, rateAmount, currency, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, d.routeId, d.transportMode, d.vehicleType || null, d.pricingModel, d.rateAmount, d.currency, d.notes || null);
  const createdRate = db.prepare('SELECT * FROM freight_rates WHERE id = ?').get(id) as Record<string, unknown>;
  void mirrorRowToSupabase('freight_rates', createdRate);
  res.status(201).json(createdRate);
});

// ── USERS & 8-ROLE RBAC DIRECTORY ────────────────────────────────────────────
router.get('/roles', authenticate, (_req: AuthedRequest, res: Response) => {
  res.json({ data: db.prepare('SELECT * FROM roles ORDER BY code ASC').all() });
});

router.get('/users', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT'), (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.phone, u.isActive, u.mustChangePassword,
              u.customerId, u.transporterId, u.driverId, u.clearingAgentId, u.createdAt,
              c.companyName as customerName, c.customerCode as customerCode,
              t.businessName as transporterName, t.verificationStatus as transporterVerificationStatus,
              d.name as driverProfileName, ca.companyName as clearingAgentName
       FROM users u
       LEFT JOIN customers c ON c.id = u.customerId
       LEFT JOIN transporters t ON t.id = u.transporterId
       LEFT JOIN drivers d ON d.id = u.driverId
       LEFT JOIN clearing_agents ca ON ca.id = u.clearingAgentId
       ORDER BY u.createdAt DESC`
    )
    .all();
  res.json({ data: rows });
});

router.post('/users', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT'), async (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(100),
    email: z.string().trim().email().toLowerCase(),
    password: z.string().min(10).max(128),
    role: z.enum(USER_ROLES),
    phone: z.string().trim().max(30).optional().nullable(),
    customerId: z.string().optional().nullable(),
    transporterId: z.string().optional().nullable(),
    driverId: z.string().optional().nullable(),
    clearingAgentId: z.string().optional().nullable(),
    mustChangePassword: z.boolean().default(true),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid user details — strong password (10+ chars) required.', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  if (req.user!.role !== 'SUPER_ADMIN' && d.role === 'SUPER_ADMIN') {
    res.status(403).json({ message: 'Only Super Administrators can assign the SUPER_ADMIN role.' });
    return;
  }
  const pwErr = validatePasswordStrength(d.password);
  if (pwErr) {
    res.status(422).json({ message: pwErr });
    return;
  }

  // Enforce tenant linkage for external portal roles
  if (d.role === 'CUSTOMER' && !d.customerId) {
    res.status(422).json({ message: 'CUSTOMER accounts must be linked to a Customer profile.' });
    return;
  }
  if (d.role === 'TRANSPORTER_ADMIN' && !d.transporterId) {
    res.status(422).json({ message: 'TRANSPORTER_ADMIN accounts must be linked to a Transporter company.' });
    return;
  }
  if (d.role === 'DRIVER' && !d.driverId) {
    res.status(422).json({ message: 'DRIVER accounts must be linked to a registered Driver profile.' });
    return;
  }
  if (d.role === 'CLEARING_AGENT' && !d.clearingAgentId) {
    res.status(422).json({ message: 'CLEARING_AGENT accounts must be linked to a Clearing Agent partner.' });
    return;
  }

  if (d.customerId && !db.prepare('SELECT id FROM customers WHERE id = ?').get(d.customerId)) {
    res.status(422).json({ message: 'Linked Customer profile does not exist.' });
    return;
  }
  if (d.transporterId && !db.prepare('SELECT id FROM transporters WHERE id = ?').get(d.transporterId)) {
    res.status(422).json({ message: 'Linked Transporter profile does not exist.' });
    return;
  }
  if (d.clearingAgentId && !db.prepare('SELECT id FROM clearing_agents WHERE id = ?').get(d.clearingAgentId)) {
    res.status(422).json({ message: 'Linked Clearing Agent profile does not exist.' });
    return;
  }

  // If driverId is provided, verify it exists and automatically link transporterId from the driver record
  let resolvedTransporterId = d.transporterId || null;
  if (d.driverId) {
    const drv = db.prepare('SELECT transporterId FROM drivers WHERE id = ?').get(d.driverId) as { transporterId: string } | undefined;
    if (!drv) {
      res.status(422).json({ message: 'Linked Driver profile does not exist.' });
      return;
    }
    resolvedTransporterId = drv.transporterId;
  }

  const existingUser = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?)').get(d.email);
  if (existingUser) {
    res.status(409).json({ message: 'A user with this email already exists.' });
    return;
  }

  const cleanPhone = d.phone?.trim() || null;
  const id = newId();
  const hashed = await hashPassword(d.password);
  const supabaseUserId = await createSupabaseAuthUserIfConfigured({
    email: d.email,
    password: d.password,
    name: d.name,
    phone: cleanPhone,
    role: d.role,
  });
  try {
    db.prepare(`
      INSERT INTO users (id, supabaseUserId, name, email, password, role, phone, customerId, transporterId, driverId, clearingAgentId, isActive, mustChangePassword, tokenVersion)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 0)
    `).run(
      id, supabaseUserId, d.name, d.email, hashed, d.role, cleanPhone,
      d.customerId || null, resolvedTransporterId, d.driverId || null, d.clearingAgentId || null,
      d.mustChangePassword ? 1 : 0
    );
    void mirrorRowToSupabase('users', db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>);
    logAudit({ userId: req.user!.id, action: 'CREATE_USER', entity: 'User', entityId: id, ipAddress: getClientIp(req), metadata: { email: d.email, role: d.role } });
    res.status(201).json(db.prepare('SELECT id, supabaseUserId, name, email, role, phone, customerId, transporterId, driverId, clearingAgentId, isActive, mustChangePassword, createdAt FROM users WHERE id = ?').get(id));
  } catch {
    res.status(409).json({ message: 'A user with this email already exists.' });
  }
});

router.put('/users/:id', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT'), async (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().email().toLowerCase().optional(),
    role: z.enum(USER_ROLES).optional(),
    phone: z.string().trim().max(30).optional().nullable(),
    customerId: z.string().optional().nullable(),
    transporterId: z.string().optional().nullable(),
    driverId: z.string().optional().nullable(),
    clearingAgentId: z.string().optional().nullable(),
    isActive: z.boolean().optional(),
    newPassword: z.string().min(10).max(128).optional().or(z.literal('')),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid user update payload', errors: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const target = db
    .prepare('SELECT id, supabaseUserId, role, email, customerId, transporterId, driverId, clearingAgentId FROM users WHERE id = ?')
    .get(req.params.id) as
    | {
        id: string;
        supabaseUserId: string | null;
        role: UserRole;
        email: string;
        customerId: string | null;
        transporterId: string | null;
        driverId: string | null;
        clearingAgentId: string | null;
      }
    | undefined;
  if (!target) {
    res.status(404).json({ message: 'User not found' });
    return;
  }
  if (req.user!.role !== 'SUPER_ADMIN' && (target.role === 'SUPER_ADMIN' || d.role === 'SUPER_ADMIN')) {
    res.status(403).json({ message: 'Only Super Administrators can modify SUPER_ADMIN accounts.' });
    return;
  }
  if (req.params.id === req.user!.id && d.isActive === false) {
    res.status(400).json({ message: 'You cannot deactivate your own active account.' });
    return;
  }
  if (target.role === 'SUPER_ADMIN' && ((d.role && d.role !== 'SUPER_ADMIN') || d.isActive === false)) {
    const remainingAdmins = (
      db
        .prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'SUPER_ADMIN' AND isActive = 1 AND id <> ?`)
        .get(target.id) as { c: number }
    ).c;
    if (remainingAdmins === 0) {
      res.status(400).json({ message: 'At least one active Super Administrator account must remain.' });
      return;
    }
  }

  const nextRole = d.role ?? target.role;
  const normalizeLink = (incoming: string | null | undefined, current: string | null) =>
    incoming === undefined ? current : incoming && incoming.trim() ? incoming.trim() : null;

  let nextCustomerId = normalizeLink(d.customerId, target.customerId);
  let nextTransporterId = normalizeLink(d.transporterId, target.transporterId);
  let nextDriverId = normalizeLink(d.driverId, target.driverId);
  let nextClearingAgentId = normalizeLink(d.clearingAgentId, target.clearingAgentId);

  // Clear incompatible partner links when switching between partner/internal roles if not explicitly supplied
  if (d.role && d.role !== target.role) {
    if (nextRole !== 'CUSTOMER' && d.customerId === undefined) nextCustomerId = null;
    if (nextRole !== 'TRANSPORTER_ADMIN' && nextRole !== 'DRIVER' && d.transporterId === undefined) nextTransporterId = null;
    if (nextRole !== 'DRIVER' && d.driverId === undefined) nextDriverId = null;
    if (nextRole !== 'CLEARING_AGENT' && d.clearingAgentId === undefined) nextClearingAgentId = null;
  }

  if (nextRole === 'CUSTOMER' && !nextCustomerId) {
    res.status(422).json({ message: 'CUSTOMER accounts must be linked to a Customer profile.' });
    return;
  }
  if (nextRole === 'TRANSPORTER_ADMIN' && !nextTransporterId) {
    res.status(422).json({ message: 'TRANSPORTER_ADMIN accounts must be linked to a Transporter company.' });
    return;
  }
  if (nextRole === 'DRIVER' && !nextDriverId) {
    res.status(422).json({ message: 'DRIVER accounts must be linked to a registered Driver profile.' });
    return;
  }
  if (nextRole === 'CLEARING_AGENT' && !nextClearingAgentId) {
    res.status(422).json({ message: 'CLEARING_AGENT accounts must be linked to a Clearing Agent partner.' });
    return;
  }

  if (nextCustomerId && !db.prepare('SELECT id FROM customers WHERE id = ?').get(nextCustomerId)) {
    res.status(422).json({ message: 'Linked Customer profile does not exist.' });
    return;
  }
  if (nextTransporterId && !db.prepare('SELECT id FROM transporters WHERE id = ?').get(nextTransporterId)) {
    res.status(422).json({ message: 'Linked Transporter profile does not exist.' });
    return;
  }
  if (nextClearingAgentId && !db.prepare('SELECT id FROM clearing_agents WHERE id = ?').get(nextClearingAgentId)) {
    res.status(422).json({ message: 'Linked Clearing Agent profile does not exist.' });
    return;
  }
  if (nextDriverId) {
    const drv = db.prepare('SELECT transporterId FROM drivers WHERE id = ?').get(nextDriverId) as { transporterId: string } | undefined;
    if (!drv) {
      res.status(422).json({ message: 'Linked Driver profile does not exist.' });
      return;
    }
    nextTransporterId = drv.transporterId;
  }

  if (d.email && d.email !== target.email.toLowerCase()) {
    const emailConflict = db.prepare('SELECT id FROM users WHERE lower(email) = lower(?) AND id <> ?').get(d.email, target.id);
    if (emailConflict) {
      res.status(409).json({ message: 'A user with this email already exists.' });
      return;
    }
  }

  const updates: Array<[string, unknown]> = [];
  if (d.name !== undefined) updates.push(['name', d.name]);
  if (d.email !== undefined) updates.push(['email', d.email]);
  if (d.role !== undefined) updates.push(['role', d.role]);
  if (d.phone !== undefined) updates.push(['phone', d.phone?.trim() || null]);
  if (d.isActive !== undefined) updates.push(['isActive', d.isActive ? 1 : 0]);
  if (nextCustomerId !== target.customerId) updates.push(['customerId', nextCustomerId]);
  if (nextTransporterId !== target.transporterId) updates.push(['transporterId', nextTransporterId]);
  if (nextDriverId !== target.driverId) updates.push(['driverId', nextDriverId]);
  if (nextClearingAgentId !== target.clearingAgentId) updates.push(['clearingAgentId', nextClearingAgentId]);

  let passwordReset = false;
  if (d.newPassword && d.newPassword.trim()) {
    const pwErr = validatePasswordStrength(d.newPassword);
    if (pwErr) {
      res.status(422).json({ message: pwErr });
      return;
    }
    const hashed = await hashPassword(d.newPassword);
    updates.push(['password', hashed]);
    updates.push(['mustChangePassword', 0]);
    updates.push(['failedLoginAttempts', 0]);
    updates.push(['lockedUntil', null]);
    passwordReset = true;
  }

  if (updates.length > 0) {
    const sets = updates.map(([col]) => `${col} = ?`).join(', ');
    const bumpVersion =
      d.isActive === false ||
      (d.role !== undefined && d.role !== target.role) ||
      (d.email !== undefined && d.email !== target.email.toLowerCase()) ||
      passwordReset
        ? ', tokenVersion = tokenVersion + 1'
        : '';
    db.prepare(`UPDATE users SET ${sets}${bumpVersion}, updatedAt = datetime('now') WHERE id = ?`).run(
      ...updates.map(([, val]) => val),
      req.params.id
    );
  }

  if (target.supabaseUserId && (d.email !== undefined || passwordReset || d.isActive !== undefined || d.name !== undefined || d.role !== undefined)) {
    void updateSupabaseAuthUserIfConfigured({
      supabaseUserId: target.supabaseUserId,
      email: d.email,
      password: passwordReset ? d.newPassword! : undefined,
      name: d.name,
      role: d.role,
      isActive: d.isActive,
    });
  }

  void mirrorRowToSupabase('users', db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id) as Record<string, unknown>);
  logAudit({
    userId: req.user!.id,
    action: 'UPDATE_USER',
    entity: 'User',
    entityId: req.params.id,
    ipAddress: getClientIp(req),
    metadata: {
      name: d.name,
      email: d.email,
      role: d.role,
      isActive: d.isActive,
      passwordReset,
    },
  });

  const updatedRow = db
    .prepare(
      `SELECT u.id, u.supabaseUserId, u.name, u.email, u.role, u.phone, u.isActive, u.mustChangePassword,
              u.customerId, u.transporterId, u.driverId, u.clearingAgentId, u.createdAt,
              c.companyName as customerName, t.businessName as transporterName,
              d.name as driverProfileName, ca.companyName as clearingAgentName
       FROM users u
       LEFT JOIN customers c ON c.id = u.customerId
       LEFT JOIN transporters t ON t.id = u.transporterId
       LEFT JOIN drivers d ON d.id = u.driverId
       LEFT JOIN clearing_agents ca ON ca.id = u.clearingAgentId
       WHERE u.id = ?`
    )
    .get(req.params.id);
  res.json(updatedRow);
});

export default router;
