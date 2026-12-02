import type { Request, Response } from 'express';
import handler from '../[...path].ts';

// Vercel rewrites nested non-auth API namespaces through this existing function
// so the Hobby plan does not need one serverless function per namespace.
export default function authApiDispatcher(req: Request, res: Response): void {
  const requestUrl = req.url || '/';
  const marker = '/_dispatcher/';
  const markerIndex = requestUrl.indexOf(marker);

  if (markerIndex >= 0) {
    const forwardedPath = requestUrl.slice(markerIndex + marker.length);
    const queryIndex = forwardedPath.indexOf('?');
    const pathname = queryIndex >= 0 ? forwardedPath.slice(0, queryIndex) : forwardedPath;
    const query = queryIndex >= 0 ? forwardedPath.slice(queryIndex) : '';
    req.url = `/api/${pathname}${query}`;
  }

  void handler(req, res);
}
