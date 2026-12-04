import { Router, type Response } from 'express';
import { z } from 'zod';
import { CURRENCIES, CUSTOMS_STATUSES } from '../config.ts';
import { db, newId } from '../db.ts';
import { mirrorRowToSupabase, mirrorRowsToSupabase } from '../supabase.ts';
import { authenticate, authorize, type AuthedRequest } from '../middleware/auth.ts';
import { dispatchNotification } from '../utils/notifications.ts';
import { computeUgxAmount, generateCode, getClientIp, logAudit } from '../utils/security.ts';

const router = Router();

// GET /api/customs/cases — Scoped by role + includes 30-day document expiry alerts
router.get('/cases', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE', 'CLEARING_AGENT', 'CUSTOMER'), (req: AuthedRequest, res: Response) => {
  const { status } = req.query as { status?: string };
  const conditions = ['1 = 1'];
  const params: unknown[] = [];

  if (req.user!.role === 'CLEARING_AGENT') {
    conditions.push('cc.clearingAgentId = ?');
    params.push(req.user!.clearingAgentId || '');
  } else if (req.user!.role === 'CUSTOMER') {
    conditions.push('s.customerId = ?');
    params.push(req.user!.customerId || '');
  }
  if (status) {
    conditions.push('cc.status = ?');
    params.push(status);
  }

  const cases = db
    .prepare(
      `SELECT cc.*, s.trackingNumber, s.shipmentNumber, s.originCity, s.originCountry, s.destCity, s.destCountry,
              s.cargoDescription, s.waybillOrBlNo, c.companyName as customerName,
              ca.companyName as clearingAgentName, ca.phone as clearingAgentPhone,
              (SELECT COUNT(*) FROM shipment_documents sd WHERE sd.customsCaseId = cc.id OR sd.shipmentId = cc.shipmentId) as docCount
       FROM customs_cases cc
       JOIN shipments s ON s.id = cc.shipmentId
       JOIN customers c ON c.id = s.customerId
       LEFT JOIN clearing_agents ca ON ca.id = cc.clearingAgentId
       WHERE ${conditions.join(' AND ')}
       ORDER BY CASE WHEN cc.status = 'CLEARED' THEN 1 ELSE 0 END, cc.createdAt DESC`
    )
    .all(...params);

  // Document expiry alerts (expiring within 30 days or already expired) across shipment docs, transporter docs, and clearing agent licences
  const in30Days = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
  const expiringShipmentDocs = ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'CLEARING_AGENT'].includes(req.user!.role)
    ? db
        .prepare(
          `SELECT sd.id, sd.title, sd.docType, sd.expiryDate, s.trackingNumber, s.id as shipmentId, 'SHIPMENT_DOCUMENT' as source
           FROM shipment_documents sd
           JOIN shipments s ON s.id = sd.shipmentId
           WHERE sd.expiryDate IS NOT NULL AND sd.expiryDate <= ?
           ORDER BY sd.expiryDate ASC`
        )
        .all(in30Days)
    : [];

  const expiringTransporterDocs = ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'].includes(req.user!.role)
    ? db
        .prepare(
          `SELECT td.id, td.title, td.docType, td.expiryDate, t.businessName as entityName, t.id as transporterId, 'TRANSPORTER_DOCUMENT' as source
           FROM transporter_documents td
           JOIN transporters t ON t.id = td.transporterId
           WHERE td.expiryDate IS NOT NULL AND td.expiryDate <= ?
           ORDER BY td.expiryDate ASC`
        )
        .all(in30Days)
    : [];

  const expiringVehicles = ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS'].includes(req.user!.role)
    ? db
        .prepare(
          `SELECT v.id, v.registrationNo, v.insuranceExpiry, v.fitnessExpiry, v.comesaPermitExpiry, t.businessName as transporterName
           FROM vehicles v
           JOIN transporters t ON t.id = v.transporterId
           WHERE v.isActive = 1 AND (
             (v.insuranceExpiry IS NOT NULL AND v.insuranceExpiry <= ?) OR
             (v.fitnessExpiry IS NOT NULL AND v.fitnessExpiry <= ?) OR
             (v.comesaPermitExpiry IS NOT NULL AND v.comesaPermitExpiry <= ?)
           )`
        )
        .all(in30Days, in30Days, in30Days)
    : [];

  res.json({
    data: cases,
    expiryAlerts: {
      shipmentDocuments: expiringShipmentDocs,
      transporterDocuments: expiringTransporterDocs,
      vehicles: expiringVehicles,
    },
  });
});

// POST /api/customs/cases — Open Customs Clearance Case & optionally log accrued duties/clearing expenses
router.post('/cases', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'CLEARING_AGENT'), (req: AuthedRequest, res: Response) => {
  const parsed = z.object({
    shipmentId: z.string().min(1),
    clearingAgentId: z.string().optional().nullable(),
    clearanceLocation: z.string().trim().min(2).max(160),
    borderPostOrPort: z.string().trim().max(140).optional().nullable(),
    declarationRef: z.string().trim().max(100).optional().nullable(),
    regimeType: z.enum(['IMPORT', 'EXPORT', 'TRANSIT', 'WAREHOUSING']).default('IMPORT'),
    dutiesTaxesAmount: z.coerce.number().min(0).default(0),
    clearingFeeAmount: z.coerce.number().min(0).default(0),
    currency: z.enum(CURRENCIES).default('UGX'),
    exchangeRate: z.coerce.number().positive().default(1),
    status: z.enum(CUSTOMS_STATUSES).default('DOCUMENTS_PENDING'),
    inspectionRequired: z.boolean().default(false),
    notes: z.string().trim().max(600).optional().nullable(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid customs clearance case details', errors: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  if (!db.prepare('SELECT id FROM shipments WHERE id = ?').get(d.shipmentId)) {
    res.status(404).json({ message: 'Shipment not found.' });
    return;
  }
  const agentId = req.user!.role === 'CLEARING_AGENT' ? req.user!.clearingAgentId : d.clearingAgentId;
  if (agentId && !db.prepare('SELECT id FROM clearing_agents WHERE id = ?').get(agentId)) {
    res.status(404).json({ message: 'Selected clearing agent not found.' });
    return;
  }
  const total = d.dutiesTaxesAmount + d.clearingFeeAmount;
  const fx = computeUgxAmount(total, d.currency, d.exchangeRate);
  const id = newId();
  const caseNumber = generateCode('BCL-CUS');

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO customs_cases (
        id, caseNumber, shipmentId, clearingAgentId, clearanceLocation, borderPostOrPort, declarationRef,
        regimeType, dutiesTaxesAmount, clearingFeeAmount, currency, exchangeRate, convertedTotalUgx, conversionDate,
        status, inspectionRequired, submittedAt, notes, updatedById
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, caseNumber, d.shipmentId, agentId || null, d.clearanceLocation, d.borderPostOrPort || null,
      d.declarationRef || null, d.regimeType, d.dutiesTaxesAmount, d.clearingFeeAmount,
      fx.currency, fx.exchangeRate, fx.convertedAmountUgx, fx.conversionDate,
      d.status, d.inspectionRequired ? 1 : 0, d.status !== 'DOCUMENTS_PENDING' ? new Date().toISOString() : null,
      d.notes || null, req.user!.id
    );

    // Record accrued clearing / duty expenses automatically if entered
    if (d.clearingFeeAmount > 0) {
      const feeFx = computeUgxAmount(d.clearingFeeAmount, d.currency, d.exchangeRate);
      db.prepare(`
        INSERT INTO shipment_expenses (id, shipmentId, clearingAgentId, customsCaseId, category, description, amount, paidAmount, paymentStatus, currency, exchangeRate, convertedAmountUgx, conversionDate, expenseDate, recordedById)
        VALUES (?, ?, ?, ?, 'CLEARING_AGENT', ?, ?, 0, 'ACCRUED', ?, ?, ?, ?, ?, ?)
      `).run(
        newId(), d.shipmentId, agentId || null, id,
        `Clearing agent fee — ${caseNumber} (${d.clearanceLocation})`,
        d.clearingFeeAmount, feeFx.currency, feeFx.exchangeRate, feeFx.convertedAmountUgx, feeFx.conversionDate,
        new Date().toISOString().slice(0, 10), req.user!.id
      );
    }
    if (d.dutiesTaxesAmount > 0) {
      const dutyFx = computeUgxAmount(d.dutiesTaxesAmount, d.currency, d.exchangeRate);
      db.prepare(`
        INSERT INTO shipment_expenses (id, shipmentId, clearingAgentId, customsCaseId, category, description, amount, paidAmount, paymentStatus, currency, exchangeRate, convertedAmountUgx, conversionDate, expenseDate, recordedById)
        VALUES (?, ?, ?, ?, 'CUSTOMS_DUTIES', ?, ?, 0, 'ACCRUED', ?, ?, ?, ?, ?, ?)
      `).run(
        newId(), d.shipmentId, agentId || null, id,
        `Customs duties & taxes — ${d.declarationRef || caseNumber}`,
        d.dutiesTaxesAmount, dutyFx.currency, dutyFx.exchangeRate, dutyFx.convertedAmountUgx, dutyFx.conversionDate,
        new Date().toISOString().slice(0, 10), req.user!.id
      );
    }
  });
  tx();

  if (agentId) {
    dispatchNotification({
      eventType: 'BORDER_PROCESSING',
      title: `Customs Case Assigned: ${caseNumber}`,
      message: `Clearance at ${d.clearanceLocation} (${d.regimeType}).`,
      entityType: 'CustomsCase',
      entityId: id,
      clearingAgentId: agentId,
    });
  }

  const createdCase = db.prepare('SELECT * FROM customs_cases WHERE id = ?').get(id) as Record<string, unknown>;
  const createdExpenses = db.prepare('SELECT * FROM shipment_expenses WHERE customsCaseId = ?').all(id) as Array<Record<string, unknown>>;
  void mirrorRowToSupabase('customs_cases', createdCase);
  if (createdExpenses.length > 0) void mirrorRowsToSupabase('shipment_expenses', createdExpenses);

  logAudit({ userId: req.user!.id, action: 'CREATE_CUSTOMS_CASE', entity: 'CustomsCase', entityId: id, ipAddress: getClientIp(req), metadata: { caseNumber, clearanceLocation: d.clearanceLocation } });
  res.status(201).json(createdCase);
});

// PATCH /api/customs/cases/:id — Update clearance status, declarations, duties, inspection & release
router.patch('/cases/:id', authenticate, authorize('SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'CLEARING_AGENT'), (req: AuthedRequest, res: Response) => {
  const existing = db.prepare('SELECT * FROM customs_cases WHERE id = ?').get(req.params.id) as
    | {
        id: string;
        shipmentId: string;
        clearingAgentId: string | null;
        caseNumber: string;
        clearanceLocation: string;
        borderPostOrPort: string | null;
        declarationRef: string | null;
        status: string;
        dutiesTaxesAmount: number;
        clearingFeeAmount: number;
        currency: string;
        exchangeRate: number;
        inspectionRequired: number;
        inspectionNotes: string | null;
        notes: string | null;
        submittedAt: string | null;
        clearedAt: string | null;
      }
    | undefined;
  if (!existing) {
    res.status(404).json({ message: 'Customs case not found' });
    return;
  }
  if (req.user!.role === 'CLEARING_AGENT' && existing.clearingAgentId !== req.user!.clearingAgentId) {
    res.status(403).json({ message: 'You may only update customs cases assigned to your agency.' });
    return;
  }

  const parsed = z.object({
    clearingAgentId: z.string().optional().nullable(),
    clearanceLocation: z.string().trim().min(2).max(160).optional(),
    borderPostOrPort: z.string().trim().max(140).optional().nullable(),
    declarationRef: z.string().trim().max(100).optional().nullable(),
    dutiesTaxesAmount: z.coerce.number().min(0).optional(),
    clearingFeeAmount: z.coerce.number().min(0).optional(),
    status: z.enum(CUSTOMS_STATUSES).optional(),
    inspectionRequired: z.boolean().optional(),
    inspectionNotes: z.string().trim().max(600).optional().nullable(),
    notes: z.string().trim().max(600).optional().nullable(),
  }).safeParse(req.body);

  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid customs update' });
    return;
  }

  const d = parsed.data;
  if (d.clearingAgentId && !db.prepare('SELECT id FROM clearing_agents WHERE id = ?').get(d.clearingAgentId)) {
    res.status(404).json({ message: 'Selected clearing agent not found.' });
    return;
  }
  const duties = d.dutiesTaxesAmount ?? existing.dutiesTaxesAmount;
  const fee = d.clearingFeeAmount ?? existing.clearingFeeAmount;
  const effectiveAgentId = d.clearingAgentId !== undefined ? (d.clearingAgentId || null) : existing.clearingAgentId;
  const effectiveLocation = d.clearanceLocation !== undefined ? d.clearanceLocation : existing.clearanceLocation;
  const effectiveBorderPost = d.borderPostOrPort !== undefined ? (d.borderPostOrPort || null) : existing.borderPostOrPort;
  const effectiveDeclRef = d.declarationRef !== undefined ? (d.declarationRef || null) : existing.declarationRef;
  const effectiveInspectionReq = d.inspectionRequired !== undefined ? (d.inspectionRequired ? 1 : 0) : existing.inspectionRequired;
  const effectiveInspectionNotes = d.inspectionNotes !== undefined ? (d.inspectionNotes || null) : existing.inspectionNotes;
  const effectiveNotes = d.notes !== undefined ? (d.notes || null) : existing.notes;
  const fx = computeUgxAmount(duties + fee, existing.currency, existing.exchangeRate);
  const nextStatus = d.status || existing.status;
  const clearedAt = nextStatus === 'CLEARED' ? existing.clearedAt || new Date().toISOString() : null;
  const submittedAt =
    existing.submittedAt ||
    (nextStatus === 'DECLARATION_FILED' || nextStatus === 'BORDER_PROCESSING' ? new Date().toISOString() : null);

  const syncExpense = (category: 'CLEARING_AGENT' | 'CUSTOMS_DUTIES', amount: number, desc: string) => {
    const expFx = computeUgxAmount(amount, existing.currency, existing.exchangeRate);
    const existingExp = db
      .prepare('SELECT id, paidAmount FROM shipment_expenses WHERE customsCaseId = ? AND category = ? LIMIT 1')
      .get(existing.id, category) as { id: string; paidAmount: number } | undefined;

    if (existingExp) {
      const paymentStatus =
        existingExp.paidAmount >= amount && amount > 0
          ? 'PAID'
          : existingExp.paidAmount > 0
            ? 'PARTIALLY_PAID'
            : 'ACCRUED';
      db.prepare(`
        UPDATE shipment_expenses
        SET clearingAgentId = ?, amount = ?, convertedAmountUgx = ?, paymentStatus = ?, description = ?, updatedAt = datetime('now')
        WHERE id = ?
      `).run(effectiveAgentId || null, amount, expFx.convertedAmountUgx, paymentStatus, desc, existingExp.id);
    } else if (amount > 0) {
      db.prepare(`
        INSERT INTO shipment_expenses (id, shipmentId, clearingAgentId, customsCaseId, category, description, amount, paidAmount, paymentStatus, currency, exchangeRate, convertedAmountUgx, conversionDate, expenseDate, recordedById)
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'ACCRUED', ?, ?, ?, ?, ?, ?)
      `).run(
        newId(),
        existing.shipmentId,
        effectiveAgentId || null,
        existing.id,
        category,
        desc,
        amount,
        expFx.currency,
        expFx.exchangeRate,
        expFx.convertedAmountUgx,
        expFx.conversionDate,
        new Date().toISOString().slice(0, 10),
        req.user!.id
      );
    }
  };

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE customs_cases
      SET clearingAgentId = ?,
          clearanceLocation = ?,
          borderPostOrPort = ?,
          declarationRef = ?,
          dutiesTaxesAmount = ?,
          clearingFeeAmount = ?,
          convertedTotalUgx = ?,
          status = ?,
          inspectionRequired = ?,
          inspectionNotes = ?,
          notes = ?,
          submittedAt = ?,
          clearedAt = ?,
          updatedById = ?,
          updatedAt = datetime('now')
      WHERE id = ?
    `).run(
      effectiveAgentId,
      effectiveLocation,
      effectiveBorderPost,
      effectiveDeclRef,
      duties,
      fee,
      fx.convertedAmountUgx,
      nextStatus,
      effectiveInspectionReq,
      effectiveInspectionNotes,
      effectiveNotes,
      submittedAt,
      clearedAt,
      req.user!.id,
      existing.id
    );

    if (d.clearingFeeAmount !== undefined || d.clearingAgentId !== undefined || d.clearanceLocation !== undefined) {
      syncExpense('CLEARING_AGENT', fee, `Clearing agent fee — ${existing.caseNumber} (${effectiveLocation})`);
    }
    if (d.dutiesTaxesAmount !== undefined || d.declarationRef !== undefined) {
      syncExpense('CUSTOMS_DUTIES', duties, `Customs duties & taxes — ${effectiveDeclRef || existing.caseNumber}`);
    }
  });
  tx();

  if (d.status && d.status !== existing.status) {
    const shp = db.prepare('SELECT trackingNumber, customerId FROM shipments WHERE id = ?').get(existing.shipmentId) as {
      trackingNumber: string;
      customerId: string;
    };

    const trackStatus = d.status === 'INSPECTION_HOLD' ? 'DELAYED' : d.status === 'CLEARED' ? 'DISPATCHED' : 'CUSTOMS_PROCESSING';
    db.prepare(`
      INSERT INTO tracking_events (id, shipmentId, status, location, isIncident, notes, isPublic, recordedById)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      newId(), existing.shipmentId, trackStatus, effectiveLocation,
      d.status === 'INSPECTION_HOLD' ? 1 : 0,
      `Customs case ${existing.caseNumber}: ${d.status.replace(/_/g, ' ')}${effectiveDeclRef ? ` (Ref: ${effectiveDeclRef})` : ''}.`,
      req.user!.id
    );

    if (d.status === 'BORDER_PROCESSING' || d.status === 'CLEARED' || d.status === 'INSPECTION_HOLD') {
      dispatchNotification({
        eventType: d.status === 'CLEARED' ? 'CUSTOMS_CLEARANCE' : 'BORDER_PROCESSING',
        title: `Customs Update (${shp.trackingNumber}): ${d.status.replace(/_/g, ' ')}`,
        message: `${effectiveLocation}${effectiveDeclRef ? ` · Declaration ${effectiveDeclRef}` : ''}`,
        entityType: 'Shipment',
        entityId: existing.shipmentId,
        customerId: shp.customerId,
        recipientRoles: ['OPERATIONS', 'MANAGEMENT'],
        requestedExternalChannels: ['EMAIL'],
      });
    }
  }

  const updatedCase = db.prepare('SELECT * FROM customs_cases WHERE id = ?').get(existing.id) as Record<string, unknown>;
  const updatedExpenses = db.prepare('SELECT * FROM shipment_expenses WHERE customsCaseId = ?').all(existing.id) as Array<Record<string, unknown>>;
  void mirrorRowToSupabase('customs_cases', updatedCase);
  if (updatedExpenses.length > 0) void mirrorRowsToSupabase('shipment_expenses', updatedExpenses);
  if (d.status && d.status !== existing.status) {
    const latestEvent = db.prepare('SELECT * FROM tracking_events WHERE shipmentId = ? ORDER BY createdAt DESC LIMIT 1').get(existing.shipmentId) as Record<string, unknown> | undefined;
    if (latestEvent) void mirrorRowToSupabase('tracking_events', latestEvent);
  }

  logAudit({ userId: req.user!.id, action: 'UPDATE_CUSTOMS_CASE', entity: 'CustomsCase', entityId: existing.id, ipAddress: getClientIp(req), metadata: d });
  res.json(updatedCase);
});

export default router;
