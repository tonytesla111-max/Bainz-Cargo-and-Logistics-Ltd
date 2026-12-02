import { next, rewrite } from '@vercel/functions';

const NESTED_API_NAMESPACES = new Set([
  'procurement',
  'finance',
  'customs',
  'shipments',
  'transporters',
  'notifications',
  'support',
  'users',
  'settings',
  'public',
  'driver',
  'customers',
]);

export default function proxy(request: Request): Response {
  const url = new URL(request.url);
  const match = url.pathname.match(/^\\/api\\/([^/]+)\\/(.*)$/);

  if (!match || !NESTED_API_NAMESPACES.has(match[1])) {
    return next();
  }

  const destination = new URL('/api/auth/dispatcher', url);
  destination.searchParams.set('__target', url.pathname);
  for (const [key, value] of url.searchParams.entries()) {
    destination.searchParams.append(key, value);
  }

  return rewrite(destination);
}
