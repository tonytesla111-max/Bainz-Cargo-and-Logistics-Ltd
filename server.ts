import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import helmet from 'helmet';
import http from 'http';
import multer from 'multer';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import { fileURLToPath } from 'url';
import { config } from './server/config.ts';
import { db, initializeDatabase } from './server/db.ts';
import { ensureSupabaseBuckets, getSupabasePublicConfig, hydrateSqliteFromSupabase, syncAllSqliteToSupabase } from './server/supabase.ts';
import { apiLimiter, canUserAccessShipment, type AuthenticatedUser } from './server/middleware/auth.ts';
import authRoutes from './server/routes/auth.ts';
import customsRoutes from './server/routes/customs.ts';
import financeRoutes from './server/routes/finance.ts';
import networkRoutes from './server/routes/network.ts';
import procurementRoutes from './server/routes/procurement.ts';
import settingsRoutes from './server/routes/settings.ts';
import shipmentRoutes, { bindShipmentsSocket } from './server/routes/shipments.ts';
import { bindNotificationSocket } from './server/utils/notifications.ts';
import { verifyToken } from './server/utils/security.ts';

function extractCookieToken(cookieHeader: string | undefined): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    if (key === 'bcl_token') {
      return decodeURIComponent(part.slice(eq + 1).trim());
    }
  }
  return undefined;
}

export async function createApp(options: { attachVite?: boolean } = {}) {
  initializeDatabase();
  const hydration = await hydrateSqliteFromSupabase(db);
  if (!hydration.ok) {
    console.error('[supabase] Startup restore was incomplete:', hydration.errors);
  }
  // Retire legacy preview/demo users and revoke their sessions only after
  // the Supabase restore has completed, so an incomplete restore is never
  // followed by a full-table sync from a partial local database.
  const retiredDemoUsers = db.prepare(`
    UPDATE users
    SET isActive = 0, tokenVersion = tokenVersion + 1, updatedAt = datetime('now')
    WHERE password LIKE '!workspace-%' AND isActive = 1
  `).run();
  if (retiredDemoUsers.changes > 0) {
    if (hydration.ok) {
      await syncAllSqliteToSupabase(db);
    } else {
      console.warn('[auth] Demo users were retired locally; Supabase sync skipped because startup restore was incomplete.');
    }
    console.info(`[auth] Retired ${retiredDemoUsers.changes} legacy demo account(s).`);
  }
  if (config.providers.supabaseStorageConfigured) {
    void ensureSupabaseBuckets();
  }
  const app = express();
  app.set('trust proxy', 1);

  const server = http.createServer(app);
  const io = new SocketIOServer(server, {
    destroyUpgrade: false,
    cors: {
      origin: config.isProduction && config.allowedOrigin ? config.allowedOrigin : true,
      credentials: true,
    },
  });

  // Authenticate Socket.io connections via auth token, Bearer header, or HttpOnly bcl_token cookie
  io.use((socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ||
        (typeof socket.handshake.headers.authorization === 'string' &&
        socket.handshake.headers.authorization.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7).trim()
          : undefined) ||
        extractCookieToken(socket.handshake.headers.cookie);

      if (!token) {
        next(new Error('Authentication required'));
        return;
      }
      const decoded = verifyToken(token);
      const user = db
        .prepare(
          `SELECT id, name, email, role, customerId, transporterId, driverId, clearingAgentId, isActive, tokenVersion
           FROM users WHERE id = ?`
        )
        .get(decoded.sub) as (AuthenticatedUser & { isActive: number; tokenVersion: number }) | undefined;

      if (!user || !user.isActive || user.tokenVersion !== decoded.tokenVersion) {
        next(new Error('Invalid session'));
        return;
      }
      socket.data.user = user;
      next();
    } catch {
      next(new Error('Invalid authentication token'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user as AuthenticatedUser;
    socket.join(`user:${user.id}`);

    socket.on('join_shipment', (shipmentId: string) => {
      if (typeof shipmentId === 'string' && canUserAccessShipment(user, shipmentId)) {
        socket.join(`shipment:${shipmentId}`);
      }
    });
    socket.on('leave_shipment', (shipmentId: string) => {
      if (typeof shipmentId === 'string') {
        socket.leave(`shipment:${shipmentId}`);
      }
    });
  });

  bindShipmentsSocket(io);
  bindNotificationSocket(io);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );
  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true, limit: '4mb' }));
  app.use('/api', apiLimiter);

  // Origin/Host CSRF protection for browser cookie-authenticated unsafe requests
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      next();
      return;
    }
    const hasAuthHeader = typeof req.headers.authorization === 'string' && req.headers.authorization.startsWith('Bearer ');
    const hasCookieToken = Boolean(extractCookieToken(req.headers.cookie));
    if (hasCookieToken && !hasAuthHeader) {
      const sourceOrigin =
        typeof req.headers.origin === 'string'
          ? req.headers.origin
          : typeof req.headers.referer === 'string'
            ? (() => {
                try {
                  return new URL(req.headers.referer).origin;
                } catch {
                  return '';
                }
              })()
            : '';

      if (sourceOrigin) {
        const expectedHost = (
          (typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'].split(',')[0].trim() : '') ||
          req.headers.host ||
          ''
        ).toLowerCase();
        let originHost = '';
        try {
          originHost = new URL(sourceOrigin).host.toLowerCase();
        } catch {
          originHost = '';
        }
        const allowedConfiguredOrigin = config.allowedOrigin ? (() => {
          try {
            return new URL(config.allowedOrigin).origin.toLowerCase();
          } catch {
            return config.allowedOrigin.toLowerCase();
          }
        })() : '';

        if (originHost && expectedHost && originHost !== expectedHost && sourceOrigin.toLowerCase() !== allowedConfiguredOrigin) {
          res.status(403).json({ message: 'Cross-origin request blocked by CSRF policy.' });
          return;
        }
      }
    }
    next();
  });

  // Persist successful API mutations to PostgreSQL before returning the response when configured.
  app.use('/api', (req: Request, res: Response, next: NextFunction) => {
    if (!config.providers.supabaseDatabaseConfigured || ['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      next();
      return;
    }
    const sendJson = res.json.bind(res);
    let persisted = false;
    res.json = ((body: unknown) => {
      if (persisted || res.statusCode >= 400) {
        return sendJson(body);
      }
      persisted = true;
      void syncAllSqliteToSupabase(db)
        .then((report) => {
          if (!report.ok) {
            console.error('[cloud-db] Mutation persistence incomplete:', report.errors);
          }
        })
        .catch((error) => {
          console.error('[cloud-db] Mutation persistence failed:', error);
        })
        .finally(() => sendJson(body));
      return res;
    }) as Response['json'];
    next();
  });

  // Health endpoint
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'Bainz Cargo & Logistics Ltd — Freight Forwarding Platform API',
      model: 'OUTSOURCED_FREIGHT_FORWARDER',
      timezone: config.defaultTimezone,
      currency: config.defaultCurrency,
    });
  });

  // Public runtime Maps browser configuration
  app.get('/api/public/maps-config', (_req: Request, res: Response) => {
    const googleMapsApiKey =
      (process.env.VITE_GOOGLE_MAPS_API_KEY || process.env.GOOGLE_MAPS_API_KEY || '').trim();
    res.json({ googleMapsApiKey });
  });

  // Public runtime Supabase configuration (never exposes server service_role key)
  app.get('/api/public/supabase-config', async (_req: Request, res: Response) => {
    res.json(await getSupabasePublicConfig());
  });

  // Domain API Routes
  app.use('/api/auth', authRoutes);
  app.use('/api', settingsRoutes);
  app.use('/api', networkRoutes);
  app.use('/api/procurement', procurementRoutes);
  app.use('/api/customs', customsRoutes);
  app.use('/api/finance', financeRoutes);
  app.use('/api', shipmentRoutes);

  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ message: 'API route not found' });
  });

  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ message: 'Uploaded file exceeds the maximum allowed size limit.' });
        return;
      }
      res.status(400).json({ message: `File upload error: ${err.message}` });
      return;
    }
    if (err instanceof SyntaxError && err.status === 400) {
      res.status(400).json({ message: 'Malformed JSON request body.' });
      return;
    }
    console.error('Unhandled server error:', err);
    res.status(500).json({ message: config.isProduction ? 'Internal server error' : err.message });
  });

  if (options.attachVite !== false) {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (!config.isProduction) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: {
          middlewareMode: true,
          allowedHosts: true,
          ws: {
            server,
            path: '/vite-hmr',
          },
        },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  return { app, server, io };
}

export async function startServer() {
  const { app, server, io } = await createApp({ attachVite: true });
  server.listen(config.port, '0.0.0.0', () => {
    console.log(`Bainz Cargo & Logistics Ltd Freight Forwarding Platform running on http://0.0.0.0:${config.port}`);
  });
  return { app, server, io };
}

const isDirectEntry =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
