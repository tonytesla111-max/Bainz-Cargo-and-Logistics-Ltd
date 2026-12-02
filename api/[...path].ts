import type { Request, Response } from 'express';
import { createApp } from '../server.ts';

// Keep one Express application warm per Vercel function instance.
// SQLite and upload scratch files are placed in /tmp because deployments are read-only.
let appPromise: ReturnType<typeof createApp> | undefined;

export default async function handler(req: Request, res: Response): Promise<void> {
  try {
    appPromise ||= createApp({ attachVite: false });
    const { app } = await appPromise;
    app(req, res);
  } catch (error) {
    console.error('[vercel-api] Failed to initialize Bainz API:', error);
    if (!res.headersSent) {
      res.status(503).json({ message: 'Bainz API is temporarily unavailable.' });
    }
  }
}
