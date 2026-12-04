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
  'vehicles',
  'drivers',
  'clearing-agents',
  'routes',
  'goods',
  'rates',
  'roles',
]);

export default function proxy(request: Request): Response {
  const url = new URL(request.url);
  const segments = url.pathname.split('/').filter(Boolean);
  const namespace = segments[0] === 'api' ? segments[1] : undefined;

  if (segments.length < 3 || !namespace || !NESTED_API_NAMESPACES.has(namespace)) {
    return next();
  }

  const destination = new URL('/api/auth/dispatcher', url);
  destination.searchParams.set('__target', url.pathname);
  for (const [key, value] of url.searchParams.entries()) {
    destination.searchParams.append(key, value);
  }

  return rewrite(destination);
}
