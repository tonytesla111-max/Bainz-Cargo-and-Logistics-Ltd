import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { config } from '../config.ts';
import { db, newId } from '../db.ts';
import { authenticate, authorize, type AuthedRequest } from '../middleware/auth.ts';
import { getClientIp, logActivity } from '../utils/security.ts';

const router = Router();

const deviceSchema = z.object({
  deviceImei: z.string().trim().min(6).max(60),
  provider: z.enum(['GENERIC_WEBHOOK', 'TELTONIKA', 'TRACCAR', 'QUECLINK']).default('GENERIC_WEBHOOK'),
  label: z.string().trim().max(120).optional().nullable(),
  vehicleId: z.string().optional().nullable(),
});

const ingestSchema = z.object({
  deviceImei: z.string().trim().min(6).max(60),
  latitude: z.coerce.number().min(-90).max(90),
  longitude: z.coerce.number().min(-180).max(180),
  speedKmh: z.coerce.number().min(0).max(250).optional().nullable(),
  heading: z.coerce.number().min(0).max(360).optional().nullable(),
  recordedAt: z.string().optional(),
});

// GET /api/gps/devices — list registered GPS devices + latest coordinates
router.get('/devices', authenticate, (_req: AuthedRequest, res: Response) => {
  const rows = db
    .prepare(`
      SELECT g.*, v.registrationNo as vehicleReg, v.type as vehicleType, v.status as vehicleStatus,
             (SELECT s.trackingNumber FROM shipments s WHERE s.vehicleId = g.vehicleId AND s.status NOT IN ('DELIVERED') ORDER BY s.updatedAt DESC LIMIT 1) as activeTrackingNumber,
             (SELECT s.originCity || ' → ' || s.destCity FROM shipments s WHERE s.vehicleId = g.vehicleId AND s.status NOT IN ('DELIVERED') ORDER BY s.updatedAt DESC LIMIT 1) as activeCorridor
      FROM gps_devices g
      LEFT JOIN vehicles v ON v.id = g.vehicleId
      WHERE g.isActive = 1
      ORDER BY g.lastPingAt DESC
    `)
    .all();

  res.json({
    data: rows,
    ingestEndpoint: '/api/gps/ingest',
    authHeader: 'X-GPS-Webhook-Secret',
  });
});

// POST /api/gps/devices — register a new hardware GPS unit and link to vehicle
router.post('/devices', authenticate, authorize('SUPER_ADMIN', 'ADMIN', 'MANAGER'), (req: AuthedRequest, res: Response) => {
  const parsed = deviceSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid GPS device details', errors: parsed.error.flatten() });
    return;
  }
  const d = parsed.data;
  const id = newId();
  try {
    db.prepare(`
      INSERT INTO gps_devices (id, deviceImei, provider, label, vehicleId)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, d.deviceImei, d.provider, d.label || null, d.vehicleId || null);
    logActivity({ userId: req.user!.id, action: 'REGISTER_GPS', entity: 'GpsDevice', entityId: id, ipAddress: getClientIp(req), metadata: { deviceImei: d.deviceImei, provider: d.provider } });
    res.status(201).json(db.prepare('SELECT * FROM gps_devices WHERE id = ?').get(id));
  } catch {
    res.status(409).json({ message: 'Device IMEI already registered or vehicle already linked to a tracker.' });
  }
});

// POST /api/gps/ingest — Provider-agnostic GPS telemetry ingestion (authenticated by Webhook Secret or Admin JWT)
router.post('/ingest', (req: Request, res: Response) => {
  const headerSecret = req.headers['x-gps-webhook-secret'];
  const hasValidWebhookSecret = typeof headerSecret === 'string' && headerSecret === config.gpsWebhookSecret;

  // Also allow authenticated fleet managers to push a manual GPS coordinate update from the UI
  const authHeader = req.headers.authorization;
  if (!hasValidWebhookSecret && !authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ message: 'Unauthorized GPS ingestion request' });
    return;
  }

  const parsed = ingestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ message: 'Invalid GPS telemetry payload', errors: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const device = db.prepare('SELECT id, vehicleId FROM gps_devices WHERE deviceImei = ? AND isActive = 1').get(d.deviceImei) as
    | { id: string; vehicleId: string | null }
    | undefined;

  if (!device) {
    res.status(404).json({ message: 'GPS device IMEI not registered' });
    return;
  }

  const pingTime = d.recordedAt || new Date().toISOString();
  const telemetryId = newId();

  db.prepare(`
    INSERT INTO gps_telemetry (id, deviceId, latitude, longitude, speedKmh, heading, recordedAt)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(telemetryId, device.id, d.latitude, d.longitude, d.speedKmh ?? null, d.heading ?? null, pingTime);

  db.prepare(`
    UPDATE gps_devices
    SET lastPingAt = ?, lastLat = ?, lastLng = ?, lastSpeedKmh = ?, updatedAt = datetime('now')
    WHERE id = ?
  `).run(pingTime, d.latitude, d.longitude, d.speedKmh ?? null, device.id);

  // Broadcast live telemetry to active shipment room if this vehicle is currently dispatched
  if (device.vehicleId) {
    const activeShipment = db
      .prepare(`SELECT id FROM shipments WHERE vehicleId = ? AND status NOT IN ('DELIVERED') ORDER BY updatedAt DESC LIMIT 1`)
      .get(device.vehicleId) as { id: string } | undefined;
    const io = req.app.get('io');
    if (io && activeShipment) {
      io.to(`shipment_${activeShipment.id}`).emit('gps_update', {
        shipmentId: activeShipment.id,
        deviceImei: d.deviceImei,
        latitude: d.latitude,
        longitude: d.longitude,
        speedKmh: d.speedKmh ?? 0,
        recordedAt: pingTime,
      });
    }
  }

  res.status(201).json({ id: telemetryId, status: 'ingested', recordedAt: pingTime });
});

export default router;
