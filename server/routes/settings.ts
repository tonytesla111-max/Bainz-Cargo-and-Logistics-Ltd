import { Router, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import { config, LOGOS_UPLOAD_DIR } from '../config.ts';
import { db, newId } from '../db.ts';
import { authenticate, authorize, uploadLimiter, type AuthedRequest } from '../middleware/auth.ts';
import {
  SUPABASE_BUCKETS,
  downloadFromSupabaseBucket,
  mirrorRowToSupabase,
  uploadToSupabaseBucket,
} from '../supabase.ts';
import { dispatchNotification } from '../utils/notifications.ts';
import { generateCode, getClientIp, logAudit, verifyFileMagicBytes } from '../utils/security.ts';

const router = Router();

const logoStorage = multer.diskStorage({
  destination: LOGOS_UPLOAD_DIR,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.png';
    cb(null, `logo-${newId()}${ext}`);
  },
});
const uploadLogo = multer({ storage: logoStorage, limits: { fileSize: 2 * 1024 * 1024, files: 1 } });

const updateSettingsSchema = z.object({
  companyName: z.string().trim().min(2).max(160).optional(),
  address: z.string().trim().max(300).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  secondaryPhone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().max(120).optional().nullable(),
  website: z.string().trim().max(200).optional().nullable(),
  registrationNo: z.string().trim().max(100).optional().nullable(),
  tin: z.string().trim().max(60).optional().nullable(),
  defaultCurrency: z.enum(['UGX', 'USD', 'EUR', 'KES', 'TZS', 'RWF', 'CNY', 'AED']).optional(),
  timezone: z.string().trim().max(60).optional(),
  dateFormat: z.enum(['DD/MM/YYYY', 'YYYY-MM-DD']).optional(),
  defaultVatRate: z.coerce.number().min(0).max(50).optional(),
  invoicePrefix: z.string().trim().min(2).max(20).optional(),
  nextInvoiceSeq: z.coerce.number().int().min(1).optional(),
  trackingPrefix: z.string().trim().min(2).max(10).optional(),
  paymentInstructions: z.string().trim().max(1000).optional().nullable(),
  invoiceTerms: z.string().trim().max(1000).optional().nullable(),
  businessDocsNotes: z.string().trim().max(1000).optional().nullable(),
});

// ── COMPANY SETTINGS ─────────────────────────────────────────────────────────
router.get('/settings', authenticate, (_req: Request, res: Response) => {
  const row = db.prepare('SELECT * FROM company_settings WHERE id = ?').get('default');
  res.json({ ...(row as Record<string, unknown>), providers: config.providers });
});

router.put('/settings', authenticate, authorize('SUPER_ADMIN'), (req: AuthedRequest, res: Response) => {
  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid company settings payload', errors: parsed.error.flatten() });
    return;
  }
  const entries = Object.entries(parsed.data).filter(([, v]) => v !== undefined);
  if (entries.length > 0) {
    const sets = entries.map(([k]) => `${k} = ?`).join(', ');
    db.prepare(`UPDATE company_settings SET ${sets}, updatedAt = datetime('now') WHERE id = 'default'`).run(
      ...entries.map(([, v]) => (v === '' ? null : v))
    );
  }
  void mirrorRowToSupabase('company_settings', db.prepare('SELECT * FROM company_settings WHERE id = ?').get('default') as Record<string, unknown>);
  logAudit({ userId: req.user?.id, action: 'SETTINGS_UPDATED', entity: 'CompanySettings', entityId: 'default', ipAddress: getClientIp(req), metadata: { fields: entries.map(([k]) => k) } });
  res.json(db.prepare('SELECT * FROM company_settings WHERE id = ?').get('default'));
});

router.post(
  '/settings/logo',
  authenticate,
  authorize('SUPER_ADMIN'),
  uploadLimiter,
  uploadLogo.single('logo'),
  async (req: AuthedRequest, res: Response) => {
    if (!req.file) {
      res.status(400).json({ message: 'Please select an image file (JPEG, PNG, or WebP).' });
      return;
    }
    const check = verifyFileMagicBytes(req.file.path);
    if (!check.valid || check.detectedMime === 'application/pdf') {
      fs.unlink(req.file.path, () => {});
      res.status(415).json({ message: 'Only valid JPEG, PNG, or WebP images are permitted.' });
      return;
    }
    const storagePath = `logos/${req.file.filename}`;
    const uploaded = await uploadToSupabaseBucket({
      bucket: SUPABASE_BUCKETS.companyLogos,
      storagePath,
      localFilePath: req.file.path,
      contentType: check.detectedMime || req.file.mimetype,
    });
    const logoUrl = uploaded.uploaded && uploaded.publicUrl ? uploaded.publicUrl : `/api/settings/logo/${req.file.filename}`;
    db.prepare(`UPDATE company_settings SET logoUrl = ?, updatedAt = datetime('now') WHERE id = 'default'`).run(logoUrl);
    void mirrorRowToSupabase('company_settings', db.prepare('SELECT * FROM company_settings WHERE id = ?').get('default') as Record<string, unknown>);
    logAudit({ userId: req.user?.id, action: 'COMPANY_LOGO_UPDATED', entity: 'CompanySettings', entityId: 'default', ipAddress: getClientIp(req) });
    res.json({ logoUrl });
  }
);

router.get('/settings/logo/:filename', async (req: Request, res: Response) => {
  const safeName = path.basename(req.params.filename);
  const fullPath = path.resolve(LOGOS_UPLOAD_DIR, safeName);
  const rel = path.relative(LOGOS_UPLOAD_DIR, fullPath);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    res.status(404).json({ message: 'Logo not found' });
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (fs.existsSync(fullPath)) {
    res.sendFile(fullPath);
    return;
  }
  const cloudBuf = await downloadFromSupabaseBucket(SUPABASE_BUCKETS.companyLogos, `logos/${safeName}`);
  if (cloudBuf) {
    const ext = path.extname(safeName).toLowerCase();
    const mime =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(cloudBuf);
    return;
  }
  res.status(404).json({ message: 'Logo not found' });
});

// ── NOTIFICATIONS ────────────────────────────────────────────────────────────
router.get('/notifications', authenticate, (req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare('SELECT * FROM notifications WHERE userId = ? ORDER BY createdAt DESC LIMIT 50')
    .all(req.user!.id);
  const unread = (
    db.prepare('SELECT COUNT(*) as c FROM notifications WHERE userId = ? AND isRead = 0').get(req.user!.id) as { c: number }
  ).c;
  res.json({ data: rows, unreadCount: unread, providers: config.providers });
});

router.patch('/notifications/:id/read', authenticate, (req: AuthedRequest, res: Response) => {
  db.prepare('UPDATE notifications SET isRead = 1 WHERE id = ? AND userId = ?').run(req.params.id, req.user!.id);
  res.json({ message: 'Marked as read' });
});

router.post('/notifications/read-all', authenticate, (req: AuthedRequest, res: Response) => {
  db.prepare('UPDATE notifications SET isRead = 1 WHERE userId = ?').run(req.user!.id);
  res.json({ message: 'All notifications marked as read' });
});

// ── CUSTOMER SUPPORT & COMPLAINTS ────────────────────────────────────────────
const createTicketSchema = z.object({
  customerId: z.string().optional(),
  shipmentId: z.string().optional().nullable(),
  subject: z.string().trim().min(3).max(160),
  category: z.enum(['GENERAL', 'TRACKING', 'CUSTOMS', 'BILLING', 'COMPLAINT', 'QUOTATION']).default('GENERAL'),
  message: z.string().trim().min(5).max(2000),
});

router.get('/support', authenticate, (req: AuthedRequest, res: Response) => {
  const conditions: string[] = ['1 = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'CUSTOMER') {
    if (!req.user!.customerId) {
      res.json({ data: [] });
      return;
    }
    conditions.push('t.customerId = ?');
    params.push(req.user!.customerId);
  } else if (!['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'].includes(req.user!.role)) {
    res.status(403).json({ message: 'Access denied' });
    return;
  }

  const rows = db
    .prepare(
      `SELECT t.*, c.companyName as customerName, s.trackingNumber, u.name as createdByName
       FROM support_tickets t
       JOIN customers c ON c.id = t.customerId
       LEFT JOIN shipments s ON s.id = t.shipmentId
       LEFT JOIN users u ON u.id = t.createdById
       WHERE ${conditions.join(' AND ')}
       ORDER BY t.createdAt DESC`
    )
    .all(...params);

  res.json({ data: rows });
});

router.post('/support', authenticate, authorize('CUSTOMER', 'SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const parsed = createTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid support request', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const customerId = req.user!.role === 'CUSTOMER' ? req.user!.customerId : d.customerId;
  if (!customerId) {
    res.status(400).json({ message: 'Customer reference is required.' });
    return;
  }
  if (!db.prepare('SELECT id FROM customers WHERE id = ?').get(customerId)) {
    res.status(404).json({ message: 'Customer profile not found.' });
    return;
  }
  if (d.shipmentId) {
    const shp = db.prepare('SELECT id, customerId FROM shipments WHERE id = ?').get(d.shipmentId) as
      | { id: string; customerId: string }
      | undefined;
    if (!shp || shp.customerId !== customerId) {
      res.status(422).json({ message: 'Selected shipment does not belong to this customer.' });
      return;
    }
  }
  const id = newId();
  const ticketNumber = generateCode('BCL-SUP');
  db.prepare(`
    INSERT INTO support_tickets (id, ticketNumber, customerId, shipmentId, subject, category, message, status, createdById)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'OPEN', ?)
  `).run(id, ticketNumber, customerId, d.shipmentId || null, d.subject, d.category, d.message, req.user!.id);

  dispatchNotification({
    eventType: 'SUPPORT_TICKET',
    title: `Support Inquiry ${ticketNumber}`,
    message: d.subject,
    entityType: 'SupportTicket',
    entityId: id,
    recipientRoles: ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'],
  });
  const createdTicket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(id) as Record<string, unknown>;
  void mirrorRowToSupabase('support_tickets', createdTicket);
  logAudit({ userId: req.user!.id, action: 'CREATE_SUPPORT_TICKET', entity: 'SupportTicket', entityId: id, ipAddress: getClientIp(req) });
  res.status(201).json(createdTicket);
});

router.patch('/support/:id', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']),
    resolutionNotes: z.string().trim().max(2000).optional().nullable(),
  }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid ticket update' });
    return;
  }
  const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(req.params.id) as { id: string; customerId: string; ticketNumber: string } | undefined;
  if (!ticket) {
    res.status(404).json({ message: 'Support ticket not found' });
    return;
  }
  db.prepare(`UPDATE support_tickets SET status = ?, resolutionNotes = ?, assignedToId = ?, updatedAt = datetime('now') WHERE id = ?`).run(
    parsed.data.status,
    parsed.data.resolutionNotes || null,
    req.user!.id,
    req.params.id
  );
  dispatchNotification({
    eventType: 'SUPPORT_TICKET',
    title: `Support Ticket ${ticket.ticketNumber} Updated`,
    message: `Status changed to ${parsed.data.status}.`,
    entityType: 'SupportTicket',
    entityId: ticket.id,
    customerId: ticket.customerId,
  });
  const updatedTicket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  void mirrorRowToSupabase('support_tickets', updatedTicket);
  res.json(updatedTicket);
});

export default router;
