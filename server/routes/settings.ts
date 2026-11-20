import { Router, type Request, type Response } from 'express';
import fs from 'fs';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import { LOGOS_UPLOAD_DIR } from '../config.ts';
import { db, newId } from '../db.ts';
import { authenticate, authorize, uploadLimiter, type AuthedRequest } from '../middleware/auth.ts';
import { getClientIp, logActivity, verifyFileMagicBytes } from '../utils/security.ts';

const router = Router();

const logoStorage = multer.diskStorage({
  destination: LOGOS_UPLOAD_DIR,
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '') || '.png';
    cb(null, `logo-${newId()}${ext}`);
  },
});

const uploadLogo = multer({
  storage: logoStorage,
  limits: { fileSize: 2 * 1024 * 1024, files: 1 },
});

const updateSettingsSchema = z.object({
  companyName: z.string().trim().min(2).max(160).optional(),
  address: z.string().trim().max(300).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  secondaryPhone: z.string().trim().max(40).optional().nullable(),
  email: z.string().trim().max(120).optional().nullable(),
  website: z.string().trim().max(200).optional().nullable(),
  registrationNo: z.string().trim().max(100).optional().nullable(),
  tin: z.string().trim().max(60).optional().nullable(),
  defaultCurrency: z.enum(['UGX', 'USD', 'KES', 'TZS', 'RWF']).optional(),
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

// GET /api/settings — authenticated users can read company profile for invoices/headers
router.get('/', authenticate, (_req: Request, res: Response) => {
  const row = db.prepare('SELECT * FROM company_settings WHERE id = ?').get('default');
  res.json(row);
});

// PUT /api/settings — SUPER_ADMIN and ADMIN only
router.put('/', authenticate, authorize('SUPER_ADMIN', 'ADMIN'), (req: AuthedRequest, res: Response) => {
  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid company settings payload', errors: parsed.error.flatten() });
    return;
  }

  const data = parsed.data;
  const entries = Object.entries(data).filter(([, v]) => v !== undefined);
  if (entries.length === 0) {
    res.json(db.prepare('SELECT * FROM company_settings WHERE id = ?').get('default'));
    return;
  }

  const sets = entries.map(([k]) => `${k} = ?`).join(', ');
  const values = entries.map(([, v]) => (v === '' ? null : v));

  db.prepare(`UPDATE company_settings SET ${sets}, updatedAt = datetime('now') WHERE id = 'default'`).run(...values);

  logActivity({
    userId: req.user?.id,
    action: 'SETTINGS_UPDATED',
    entity: 'CompanySettings',
    entityId: 'default',
    ipAddress: getClientIp(req),
    metadata: { updatedFields: entries.map(([k]) => k) },
  });

  res.json(db.prepare('SELECT * FROM company_settings WHERE id = ?').get('default'));
});

// POST /api/settings/logo — upload company logo with magic-byte verification
router.post(
  '/logo',
  authenticate,
  authorize('SUPER_ADMIN', 'ADMIN'),
  uploadLimiter,
  uploadLogo.single('logo'),
  (req: AuthedRequest, res: Response) => {
    if (!req.file) {
      res.status(400).json({ message: 'Please select an image file (JPEG, PNG, or WebP).' });
      return;
    }

    const check = verifyFileMagicBytes(req.file.path);
    if (!check.valid || check.detectedMime === 'application/pdf') {
      fs.unlink(req.file.path, () => {});
      res.status(415).json({ message: 'Only valid JPEG, PNG, or WebP logo images are allowed.' });
      return;
    }

    const logoUrl = `/api/settings/logo/${req.file.filename}`;
    db.prepare(`UPDATE company_settings SET logoUrl = ?, updatedAt = datetime('now') WHERE id = 'default'`).run(
      logoUrl
    );

    logActivity({
      userId: req.user?.id,
      action: 'COMPANY_LOGO_UPDATED',
      entity: 'CompanySettings',
      entityId: 'default',
      ipAddress: getClientIp(req),
      metadata: { logoUrl },
    });

    res.json({ logoUrl });
  }
);

// GET /api/settings/logo/:filename — serve company logo safely
router.get('/logo/:filename', (req: Request, res: Response) => {
  const safeName = path.basename(req.params.filename);
  const fullPath = path.resolve(LOGOS_UPLOAD_DIR, safeName);
  const rel = path.relative(LOGOS_UPLOAD_DIR, fullPath);
  if (rel.startsWith('..') || path.isAbsolute(rel) || !fs.existsSync(fullPath)) {
    res.status(404).json({ message: 'Logo not found' });
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(fullPath);
});

export default router;
