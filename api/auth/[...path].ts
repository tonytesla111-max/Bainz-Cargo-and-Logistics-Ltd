import type { Request, Response } from 'express';
import handler from '../[...path].ts';

function restoreOriginalApiPath(req: Request): void {
  const requestUrl = req.url || '/';
  const marker = '/_dispatcher/';
  const markerIndex = requestUrl.indexOf(marker);

  // Vercel's filesystem function matcher passes a single segment to this
  // function, so nested API paths are carried in a query parameter.
  const target = req.query.__target;
  if (typeof target === 'string' && target.startsWith('/api/') && !target.startsWith('/api/auth/')) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(req.query)) {
      if (key === '__target' || value === undefined) continue;
      if (Array.isArray(value)) {
        for (const item of value) params.append(key, String(item));
      } else {
        params.append(key, String(value));
      }
    }
    req.url = `${target}${params.size ? `?${params.toString()}` : ''}`;
    return;
  }

  // Retain compatibility with path-style dispatcher URLs if Vercel forwards
  // the full destination pathname instead of its single-segment function URL.
  if (markerIndex >= 0) {
    const forwardedPath = requestUrl.slice(markerIndex + marker.length);
    const queryIndex = forwardedPath.indexOf('?');
    const pathname = queryIndex >= 0 ? forwardedPath.slice(0, queryIndex) : forwardedPath;
    const query = queryIndex >= 0 ? forwardedPath.slice(queryIndex) : '';
    req.url = `/api/${pathname}${query}`;
  }
}

export default function authApiDispatcher(req: Request, res: Response): void {
  restoreOriginalApiPath(req);
  void handler(req, res);
}
