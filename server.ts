import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import helmet from 'helmet';
import http from 'http';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import { config } from './server/config.ts';
import { db, initializeDatabase } from './server/db.ts';
import { apiLimiter, canUserAccessShipment, type AuthUser } from './server/middleware/auth.ts';
import authRoutes from './server/routes/auth.ts';
import financeRoutes from './server/routes/finance.ts';
import gpsRoutes from './server/routes/gps.ts';
import masterRoutes from './server/routes/masters.ts';
import procurementRoutes from './server/routes/procurement.ts';
import settingsRoutes from './server/routes/settings.ts';
import shipmentRoutes from './server/routes/shipments.ts';
import { verifyToken } from './server/utils/security.ts';

initializeDatabase();

const app = express();
const server = http.createServer(app);

// Security headers (relaxed CSP in dev for Vite inline module scripts & map tiles)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Real-time Socket.io with JWT + tokenVersion + row-level shipment room authorization
const io = new SocketIOServer(server, {
  cors: {
    origin: true,
    credentials: true,
  },
});
app.set('io', io);

io.on('connection', (socket) => {
  const token = socket.handshake.auth?.token;
  if (typeof token !== 'string' || !token) {
    socket.disconnect(true);
    return;
  }
  let user: AuthUser | undefined;
  try {
    const decoded = verifyToken(token);
    user = db
      .prepare('SELECT id, name, email, role, isActive, mustChangePassword, tokenVersion, companyId FROM users WHERE id = ?')
      .get(decoded.userId) as AuthUser | undefined;
    if (!user || !user.isActive || user.tokenVersion !== decoded.tokenVersion) {
      socket.disconnect(true);
      return;
    }
  } catch {
    socket.disconnect(true);
    return;
  }

  socket.on('join_shipment', (shipmentId: unknown) => {
    if (typeof shipmentId === 'string' && shipmentId.length <= 100 && user && canUserAccessShipment(user, shipmentId)) {
      socket.join(`shipment_${shipmentId}`);
    }
  });

  socket.on('leave_shipment', (shipmentId: unknown) => {
    if (typeof shipmentId === 'string' && shipmentId.length <= 100) {
      socket.leave(`shipment_${shipmentId}`);
    }
  });
});

// Rate limit API endpoints
app.use('/api', apiLimiter);

// Health endpoint
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    status: 'ok',
    service: 'Bainz Cargo & Logistics Ltd API',
    timezone: config.defaultTimezone,
    currency: config.defaultCurrency,
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/procurement', procurementRoutes);
app.use('/api/gps', gpsRoutes);
app.use('/api/finance', financeRoutes);
app.use('/api', masterRoutes);
app.use('/api', shipmentRoutes);

// Centralized API Error Handler
app.use((err: Error & { code?: string; status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  if (err.code === 'LIMIT_FILE_SIZE') {
    res.status(413).json({ message: 'File exceeds maximum allowed size.' });
    return;
  }
  const status = err.status || 500;
  res.status(status).json({
    message: status === 500 ? 'Internal server error' : err.message,
  });
});

async function attachFrontend(): Promise<void> {
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!config.isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(config.port, '0.0.0.0', () => {
    console.log(`Bainz Cargo & Logistics Ltd platform listening on http://0.0.0.0:${config.port}`);
  });
}

attachFrontend();
