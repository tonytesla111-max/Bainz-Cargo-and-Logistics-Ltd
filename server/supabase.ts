import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type Database from 'better-sqlite3';
import fs from 'fs';

export const SUPABASE_BUCKETS = {
  shipmentDocuments: 'shipment-documents',
  transporterDocuments: 'transporter-documents',
  podDeliveries: 'pod-deliveries',
  companyLogos: 'company-logos',
} as const;

export type SupabaseBucketName = (typeof SUPABASE_BUCKETS)[keyof typeof SUPABASE_BUCKETS];

export interface SupabasePublicConfig {
  configured: boolean;
  backendConfigured: boolean;
  storageConfigured: boolean;
  url: string;
  anonKey: string;
  googleEnabled: boolean;
  emailEnabled: boolean;
  buckets: typeof SUPABASE_BUCKETS;
}

export interface VerifiedSupabaseUser {
  id: string;
  email: string;
  name: string;
  phone?: string;
  avatarUrl?: string;
  emailConfirmed: boolean;
  provider: string;
  providers: string[];
}

export interface SupabaseHealthReport {
  configured: boolean;
  backendConfigured: boolean;
  storageConfigured: boolean;
  authReachable: boolean;
  databaseReachable: boolean;
  storageReachable: boolean;
  googleEnabled: boolean;
  emailEnabled: boolean;
  url: string;
  buckets: Array<{ name: string; exists: boolean; public: boolean }>;
  tableCounts?: {
    users: number | null;
    shipments: number | null;
    customers: number | null;
  };
  needsSqlMigration: boolean;
  message: string;
}

interface AuthSettingsCache {
  expiresAt: number;
  url: string;
  authReachable: boolean;
  emailEnabled: boolean;
  googleEnabled: boolean;
}

let authSettingsCache: AuthSettingsCache | null = null;
let adminClientCache: { key: string; client: SupabaseClient } | null = null;

function readEnv() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  return { url, anonKey, serviceRoleKey };
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  const { url, serviceRoleKey } = readEnv();
  if (!url || !serviceRoleKey) return null;
  const cacheKey = `${url}::${serviceRoleKey.slice(-12)}`;
  if (adminClientCache && adminClientCache.key === cacheKey) {
    return adminClientCache.client;
  }
  const client = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  adminClientCache = { key: cacheKey, client };
  return client;
}

async function fetchSupabaseAuthSettings(force = false): Promise<{
  authReachable: boolean;
  emailEnabled: boolean;
  googleEnabled: boolean;
}> {
  const { url, anonKey, serviceRoleKey } = readEnv();
  const key = anonKey || serviceRoleKey;
  if (!url || !key) {
    return { authReachable: false, emailEnabled: false, googleEnabled: false };
  }

  if (!force && authSettingsCache && authSettingsCache.url === url && authSettingsCache.expiresAt > Date.now()) {
    return {
      authReachable: authSettingsCache.authReachable,
      emailEnabled: authSettingsCache.emailEnabled,
      googleEnabled: authSettingsCache.googleEnabled,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: key },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { authReachable: false, emailEnabled: true, googleEnabled: false };
    }
    const data = (await res.json()) as {
      external?: Record<string, boolean>;
    };
    const emailEnabled = data.external?.email !== false;
    const googleEnabled = Boolean(data.external?.google);
    authSettingsCache = {
      expiresAt: Date.now() + 60_000,
      url,
      authReachable: true,
      emailEnabled,
      googleEnabled,
    };
    return { authReachable: true, emailEnabled, googleEnabled };
  } catch {
    return { authReachable: false, emailEnabled: true, googleEnabled: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function getSupabasePublicConfig(forceRefresh = false): Promise<SupabasePublicConfig> {
  const env = readEnv();
  const configured = Boolean(env.url && env.anonKey);
  const backendConfigured = Boolean(env.url && env.serviceRoleKey);
  const settings = configured || backendConfigured ? await fetchSupabaseAuthSettings(forceRefresh) : {
    authReachable: false,
    emailEnabled: false,
    googleEnabled: false,
  };

  return {
    configured,
    backendConfigured,
    storageConfigured: backendConfigured,
    url: env.url,
    anonKey: env.anonKey,
    googleEnabled: settings.googleEnabled,
    emailEnabled: settings.emailEnabled,
    buckets: SUPABASE_BUCKETS,
  };
}

/**
 * Verifies a Supabase Auth access JWT server-side via Supabase Auth (/auth/v1/user)
 * using the server admin client (preferred) or anon key verification call.
 */
export async function verifySupabaseJwt(accessToken: string): Promise<VerifiedSupabaseUser> {
  const { url, anonKey } = readEnv();
  const cleanToken = accessToken.trim();
  if (!cleanToken || cleanToken.length < 20) {
    throw new Error('SUPABASE_INVALID_TOKEN');
  }

  const admin = getSupabaseAdminClient();
  let authUser: {
    id: string;
    email?: string;
    phone?: string;
    email_confirmed_at?: string | null;
    user_metadata?: Record<string, unknown>;
    app_metadata?: Record<string, unknown>;
  } | null = null;

  if (admin) {
    const { data, error } = await admin.auth.getUser(cleanToken);
    if (error || !data?.user) {
      throw new Error(error?.message || 'SUPABASE_TOKEN_VERIFICATION_FAILED');
    }
    authUser = data.user;
  } else if (url && anonKey) {
    const res = await fetch(`${url}/auth/v1/user`, {
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${cleanToken}`,
      },
    });
    if (!res.ok) {
      throw new Error('SUPABASE_TOKEN_VERIFICATION_FAILED');
    }
    authUser = (await res.json()) as typeof authUser;
  } else {
    throw new Error('SUPABASE_NOT_CONFIGURED');
  }

  if (!authUser?.id || !authUser.email) {
    throw new Error('SUPABASE_USER_MISSING_EMAIL');
  }

  const meta = authUser.user_metadata || {};
  const appMeta = authUser.app_metadata || {};
  const rawName =
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    authUser.email.split('@')[0];

  const providers = Array.isArray(appMeta.providers)
    ? appMeta.providers.filter((p): p is string => typeof p === 'string')
    : typeof appMeta.provider === 'string'
      ? [appMeta.provider]
      : ['email'];

  return {
    id: authUser.id,
    email: authUser.email.toLowerCase(),
    name: rawName.trim() || authUser.email.split('@')[0],
    phone: authUser.phone || (typeof meta.phone === 'string' ? meta.phone : undefined),
    avatarUrl:
      typeof meta.avatar_url === 'string'
        ? meta.avatar_url
        : typeof meta.picture === 'string'
          ? meta.picture
          : undefined,
    emailConfirmed: Boolean(authUser.email_confirmed_at),
    provider: typeof appMeta.provider === 'string' ? appMeta.provider : providers[0] || 'email',
    providers,
  };
}

const BUCKET_SPECS: Array<{
  name: SupabaseBucketName;
  public: boolean;
  fileSizeLimit: number;
  allowedMimeTypes: string[];
}> = [
  {
    name: SUPABASE_BUCKETS.shipmentDocuments,
    public: false,
    fileSizeLimit: 15 * 1024 * 1024,
    allowedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  },
  {
    name: SUPABASE_BUCKETS.transporterDocuments,
    public: false,
    fileSizeLimit: 10 * 1024 * 1024,
    allowedMimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
  },
  {
    name: SUPABASE_BUCKETS.podDeliveries,
    public: false,
    fileSizeLimit: 10 * 1024 * 1024,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
  },
  {
    name: SUPABASE_BUCKETS.companyLogos,
    public: true,
    fileSizeLimit: 2 * 1024 * 1024,
    allowedMimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
  },
];

export async function ensureSupabaseBuckets(): Promise<{
  ok: boolean;
  created: string[];
  existing: string[];
  message: string;
}> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      ok: false,
      created: [],
      existing: [],
      message: 'Cloud storage URL and service credentials are required on the server to manage storage buckets.',
    };
  }

  try {
    const { data: listed, error: listErr } = await admin.storage.listBuckets();
    if (listErr) {
      return { ok: false, created: [], existing: [], message: listErr.message };
    }
    const existingSet = new Set((listed || []).map((b) => b.name));
    const created: string[] = [];
    const existing: string[] = [];

    for (const spec of BUCKET_SPECS) {
      if (existingSet.has(spec.name)) {
        existing.push(spec.name);
        continue;
      }
      const { error: createErr } = await admin.storage.createBucket(spec.name, {
        public: spec.public,
        fileSizeLimit: spec.fileSizeLimit,
        allowedMimeTypes: spec.allowedMimeTypes,
      });
      if (createErr && !createErr.message.toLowerCase().includes('already')) {
        throw createErr;
      }
      created.push(spec.name);
    }

    return {
      ok: true,
      created,
      existing,
      message:
        created.length > 0
          ? `Created ${created.length} bucket(s): ${created.join(', ')}.`
          : `All ${existing.length} Bainz Cargo storage buckets verified.`,
    };
  } catch (err) {
    return {
      ok: false,
      created: [],
      existing: [],
      message: err instanceof Error ? err.message : 'Unable to ensure cloud storage buckets.',
    };
  }
}

export async function uploadToSupabaseBucket(params: {
  bucket: SupabaseBucketName;
  storagePath: string;
  localFilePath?: string;
  fileBuffer?: Buffer;
  contentType: string;
}): Promise<{ uploaded: boolean; bucket: SupabaseBucketName; path: string; publicUrl?: string }> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return { uploaded: false, bucket: params.bucket, path: params.storagePath };
  }

  try {
    const payloadBuffer =
      params.fileBuffer ?? (params.localFilePath ? fs.readFileSync(params.localFilePath) : null);
    if (!payloadBuffer) {
      return { uploaded: false, bucket: params.bucket, path: params.storagePath };
    }

    const { error } = await admin.storage
      .from(params.bucket)
      .upload(params.storagePath, payloadBuffer, {
        contentType: params.contentType,
        upsert: true,
      });

    if (error) {
      console.warn(`[supabase] Non-blocking bucket upload skipped (${params.bucket}):`, error.message);
      return { uploaded: false, bucket: params.bucket, path: params.storagePath };
    }

    let publicUrl: string | undefined;
    if (params.bucket === SUPABASE_BUCKETS.companyLogos) {
      const { data } = admin.storage.from(params.bucket).getPublicUrl(params.storagePath);
      publicUrl = data.publicUrl;
    }

    return { uploaded: true, bucket: params.bucket, path: params.storagePath, publicUrl };
  } catch (err) {
    console.warn(`[supabase] Bucket upload error (${params.bucket}):`, err instanceof Error ? err.message : err);
    return { uploaded: false, bucket: params.bucket, path: params.storagePath };
  }
}

export async function downloadFromSupabaseBucket(
  bucket: string,
  storagePath: string
): Promise<Buffer | null> {
  const admin = getSupabaseAdminClient();
  if (!admin || !bucket || !storagePath) return null;
  try {
    const { data, error } = await admin.storage.from(bucket).download(storagePath);
    if (error || !data) return null;
    const arrayBuffer = await data.arrayBuffer();
    return Buffer.from(arrayBuffer);
  } catch {
    return null;
  }
}

export async function createSupabaseAuthUserIfConfigured(params: {
  email: string;
  password: string;
  name: string;
  phone?: string | null;
  role: string;
  companyName?: string | null;
}): Promise<string | null> {
  const admin = getSupabaseAdminClient();
  if (!admin) return null;
  try {
    const { data, error } = await admin.auth.admin.createUser({
      email: params.email,
      password: params.password,
      email_confirm: true,
      user_metadata: {
        name: params.name,
        full_name: params.name,
        phone: params.phone || undefined,
        role: params.role,
        companyName: params.companyName || undefined,
      },
    });
    if (error) {
      return null;
    }
    return data.user?.id || null;
  } catch {
    return null;
  }
}

export async function updateSupabaseAuthUserIfConfigured(params: {
  supabaseUserId?: string | null;
  email?: string;
  password?: string;
  name?: string;
  phone?: string | null;
  role?: string;
  isActive?: boolean;
}): Promise<boolean> {
  if (!params.supabaseUserId) return false;
  const admin = getSupabaseAdminClient();
  if (!admin) return false;

  try {
    const attrs: {
      email?: string;
      password?: string;
      email_confirm?: boolean;
      ban_duration?: string;
      user_metadata?: Record<string, unknown>;
    } = {};

    if (params.email) {
      attrs.email = params.email.toLowerCase();
      attrs.email_confirm = true;
    }
    if (params.password) {
      attrs.password = params.password;
    }
    if (params.isActive !== undefined) {
      attrs.ban_duration = params.isActive ? 'none' : '876000h';
    }
    if (params.name || params.phone !== undefined || params.role) {
      attrs.user_metadata = {
        ...(params.name ? { name: params.name, full_name: params.name } : {}),
        ...(params.phone !== undefined ? { phone: params.phone || undefined } : {}),
        ...(params.role ? { role: params.role } : {}),
      };
    }

    if (Object.keys(attrs).length === 0) return false;
    const { error } = await admin.auth.admin.updateUserById(params.supabaseUserId, attrs);
    if (error) {
      console.warn('[supabase] Auth user sync skipped:', error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function sanitizeMirrorRow(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v === undefined) continue;
    if (table === 'roles' && k === 'permissionsJson' && typeof v === 'string') {
      try {
        clean[k] = JSON.parse(v);
        continue;
      } catch {
        clean[k] = [];
        continue;
      }
    }
    if (k === 'password') {
      // Never sync local bcrypt hashes into public Postgres rows unnecessarily; store non-secret marker
      clean[k] = typeof v === 'string' && v.startsWith('!') ? v : '!local-bcrypt-managed';
      continue;
    }
    clean[k] = v === '' ? null : v;
  }
  return clean;
}

function getConflictColumn(table: string): string {
  if (table === 'schema_meta') return 'key';
  if (table === 'roles') return 'code';
  return 'id';
}

/**
 * Mirrors an operational record to Supabase PostgreSQL via PostgREST upsert when
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are configured. Never blocks core SQLite transactions.
 */
export async function mirrorRowToSupabase(
  table: string,
  row: Record<string, unknown> | null | undefined
): Promise<void> {
  if (!row) return;
  const admin = getSupabaseAdminClient();
  if (!admin) return;

  try {
    const clean = sanitizeMirrorRow(table, row);
    const { error } = await admin.from(table).upsert(clean, { onConflict: getConflictColumn(table) });
    if (error) {
      console.warn(`[supabase] Non-blocking mirror skipped (${table}):`, error.message);
    }
  } catch (err) {
    console.warn(`[supabase] Mirror error (${table}):`, err instanceof Error ? err.message : err);
  }
}

export async function mirrorRowsToSupabase(
  table: string,
  rows: Array<Record<string, unknown>>
): Promise<{ ok: boolean; count: number; error?: string }> {
  const admin = getSupabaseAdminClient();
  if (!admin) return { ok: false, count: 0, error: 'SUPABASE_NOT_CONFIGURED' };
  if (rows.length === 0) return { ok: true, count: 0 };

  const cleanRows = rows.map((r) => sanitizeMirrorRow(table, r));
  const chunkSize = 200;
  for (let i = 0; i < cleanRows.length; i += chunkSize) {
    const chunk = cleanRows.slice(i, i + chunkSize);
    const { error } = await admin.from(table).upsert(chunk, { onConflict: getConflictColumn(table) });
    if (error) {
      return { ok: false, count: i, error: error.message };
    }
  }
  return { ok: true, count: cleanRows.length };
}

const SYNC_TABLE_ORDER = [
  'schema_meta',
  'company_settings',
  'roles',
  'customers',
  'transporters',
  'transporter_documents',
  'clearing_agents',
  'vehicles',
  'drivers',
  'users',
  'routes',
  'goods_types',
  'freight_rates',
  'customer_quotations',
  'shipments',
  'shipment_items',
  'shipment_legs',
  'rfqs',
  'rfq_invitations',
  'transporter_bids',
  'transporter_assignments',
  'customs_cases',
  'shipment_documents',
  'tracking_events',
  'gps_locations',
  'delivery_confirmations',
  'customer_invoices',
  'customer_invoice_items',
  'credit_notes',
  'customer_payments',
  'transporter_invoices',
  'transporter_payments',
  'shipment_expenses',
  'notifications',
  'support_tickets',
  'audit_logs',
] as const;

export async function hydrateSqliteFromSupabase(sqliteDb: Database.Database): Promise<{
  ok: boolean;
  restoredTables: number;
  restoredRows: number;
  errors: Array<{ table: string; error: string }>;
}> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return { ok: false, restoredTables: 0, restoredRows: 0, errors: [{ table: 'system', error: 'SUPABASE_SERVICE_ROLE_KEY is not configured.' }] };
  }

  let restoredTables = 0;
  let restoredRows = 0;
  const errors: Array<{ table: string; error: string }> = [];

  for (const table of SYNC_TABLE_ORDER) {
    try {
      let offset = 0;
      let tableRows = 0;
      while (true) {
        const { data, error } = await admin.from(table).select('*').range(offset, offset + 499);
        if (error) throw error;
        const rows = (data || []) as Array<Record<string, unknown>>;
        if (rows.length === 0) break;

        for (const row of rows) {
          const columns = Object.keys(row);
          if (columns.length === 0) continue;

          // A previous serverless instance may have created a local user before
          // its first Supabase restore. The email is unique in both stores, so
          // the canonical Supabase row must replace that stale local identity.
          // Remove only the conflicting local ID; FK actions preserve linked
          // operational rows according to each table's declared constraints.
          if (table === 'users' && typeof row.email === 'string' && typeof row.id === 'string') {
            sqliteDb.prepare('DELETE FROM users WHERE lower(email) = lower(?) AND id <> ?').run(row.email, row.id);
          }

          const columnSql = columns.map((column) => `"${column.replace(/"/g, '""')}"`).join(', ');
          const placeholders = columns.map(() => '?').join(', ');
          const values = columns.map((column) => {
            const value = row[column];
            return value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
          });
          sqliteDb.prepare(`INSERT OR REPLACE INTO ${table} (${columnSql}) VALUES (${placeholders})`).run(...(values as any[]));
          tableRows++;
        }

        offset += rows.length;
        if (rows.length < 500) break;
      }
      restoredTables++;
      restoredRows += tableRows;
    } catch (error) {
      errors.push({ table, error: error instanceof Error ? error.message : 'Supabase restore failed' });
    }
  }

  return { ok: errors.length === 0, restoredTables, restoredRows, errors };
}

const SYNC_TABLE_GROUPS: ReadonlyArray<ReadonlyArray<(typeof SYNC_TABLE_ORDER)[number]>> = [
  ['schema_meta', 'company_settings', 'roles', 'customers', 'transporters', 'clearing_agents', 'routes', 'goods_types'],
  ['transporter_documents', 'vehicles', 'freight_rates', 'customer_quotations'],
  ['drivers', 'shipments'],
  ['users', 'shipment_items', 'shipment_legs', 'rfqs', 'customs_cases', 'customer_invoices', 'transporter_invoices'],
  ['rfq_invitations', 'transporter_bids', 'transporter_assignments', 'shipment_documents', 'tracking_events', 'gps_locations', 'delivery_confirmations', 'customer_invoice_items', 'credit_notes', 'customer_payments', 'transporter_payments', 'shipment_expenses'],
  ['notifications', 'support_tickets', 'audit_logs'],
];

export async function syncAllSqliteToSupabase(sqliteDb: Database.Database): Promise<{
  ok: boolean;
  syncedTables: number;
  totalRows: number;
  errors: Array<{ table: string; error: string }>;
  message: string;
}> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    return {
      ok: false,
      syncedTables: 0,
      totalRows: 0,
      errors: [{ table: 'system', error: 'Cloud database URL and service credentials must be set on the server.' }],
      message: 'Cloud database service credentials are not configured.',
    };
  }

  let syncedTables = 0;
  let totalRows = 0;
  const errors: Array<{ table: string; error: string }> = [];

  for (const group of SYNC_TABLE_GROUPS) {
    const results = await Promise.all(
      group.map(async (table) => {
        try {
          const rows = sqliteDb.prepare(`SELECT * FROM ${table}`).all() as Array<Record<string, unknown>>;
          if (rows.length === 0) {
            return { table, ok: true, count: 0 };
          }
          const res = await mirrorRowsToSupabase(table, rows);
          return { table, ok: res.ok, count: res.count, error: res.error };
        } catch (err) {
          return { table, ok: false, count: 0, error: err instanceof Error ? err.message : 'Sync failed' };
        }
      })
    );

    for (const item of results) {
      if (item.ok) {
        syncedTables++;
        totalRows += item.count;
      } else if (item.error) {
        errors.push({ table: item.table, error: item.error });
      }
    }
  }

  const ok = errors.length === 0;
  return {
    ok,
    syncedTables,
    totalRows,
    errors,
    message: ok
      ? `Synced ${totalRows} records across ${syncedTables} PostgreSQL tables.`
      : `Synced ${totalRows} records (${syncedTables} tables); ${errors.length} table(s) failed — verify SQL migrations 001–004 are applied.`,
  };
}

export async function checkSupabaseBackendHealth(): Promise<SupabaseHealthReport> {
  const env = readEnv();
  const configured = Boolean(env.url && env.anonKey);
  const backendConfigured = Boolean(env.url && env.serviceRoleKey);

  if (!configured && !backendConfigured) {
    return {
      configured: false,
      backendConfigured: false,
      storageConfigured: false,
      authReachable: false,
      databaseReachable: false,
      storageReachable: false,
      googleEnabled: false,
      emailEnabled: false,
      url: env.url,
      buckets: BUCKET_SPECS.map((b) => ({ name: b.name, exists: false, public: b.public })),
      needsSqlMigration: true,
      message: 'Configure cloud authentication and PostgreSQL environment variables on the server to enable cloud sync and storage.',
    };
  }

  const authStatus = await fetchSupabaseAuthSettings(true);
  const admin = getSupabaseAdminClient();

  if (!admin) {
    return {
      configured,
      backendConfigured: false,
      storageConfigured: false,
      authReachable: authStatus.authReachable,
      databaseReachable: false,
      storageReachable: false,
      googleEnabled: authStatus.googleEnabled,
      emailEnabled: authStatus.emailEnabled,
      url: env.url,
      buckets: BUCKET_SPECS.map((b) => ({ name: b.name, exists: false, public: b.public })),
      needsSqlMigration: true,
      message: authStatus.authReachable
        ? 'Cloud authentication reachable; add server service credentials for PostgreSQL sync & storage buckets.'
        : 'Unable to reach cloud authentication endpoint.',
    };
  }

  let storageReachable = false;
  let bucketReport = BUCKET_SPECS.map((b) => ({ name: b.name, exists: false, public: b.public }));
  try {
    const { data: listed, error } = await admin.storage.listBuckets();
    if (!error && listed) {
      storageReachable = true;
      const map = new Map(listed.map((b) => [b.name, b]));
      bucketReport = BUCKET_SPECS.map((spec) => ({
        name: spec.name,
        exists: map.has(spec.name),
        public: map.get(spec.name)?.public ?? spec.public,
      }));
    }
  } catch {
    storageReachable = false;
  }

  let databaseReachable = false;
  let needsSqlMigration = false;
  let tableCounts: { users: number | null; shipments: number | null; customers: number | null } | undefined;

  try {
    const [uRes, sRes, cRes] = await Promise.all([
      admin.from('users').select('id', { count: 'exact', head: true }),
      admin.from('shipments').select('id', { count: 'exact', head: true }),
      admin.from('customers').select('id', { count: 'exact', head: true }),
    ]);

    if (uRes.error) {
      needsSqlMigration =
        uRes.error.message.includes('schema cache') ||
        uRes.error.message.includes('does not exist') ||
        uRes.error.code === 'PGRST205';
      databaseReachable = false;
    } else {
      databaseReachable = true;
      tableCounts = {
        users: uRes.count ?? 0,
        shipments: sRes.count ?? 0,
        customers: cRes.count ?? 0,
      };
    }
  } catch {
    databaseReachable = false;
  }

  const allBucketsReady = bucketReport.every((b) => b.exists);
  let message = 'Cloud Auth, PostgreSQL & 4 Storage buckets connected.';
  if (!databaseReachable && needsSqlMigration) {
    message = 'Cloud Auth & Storage connected. Run SQL migrations 001–004 in the database SQL editor to activate PostgreSQL tables & RLS.';
  } else if (!allBucketsReady) {
    message = 'Some cloud storage buckets are missing. Click "Verify Buckets" to initialize them.';
  } else if (!authStatus.googleEnabled) {
    message = 'Cloud Auth (Email) & Storage active. Enable Google OAuth in your cloud auth provider settings to allow Google Sign-In.';
  }

  return {
    configured,
    backendConfigured,
    storageConfigured: true,
    authReachable: authStatus.authReachable,
    databaseReachable,
    storageReachable,
    googleEnabled: authStatus.googleEnabled,
    emailEnabled: authStatus.emailEnabled,
    url: env.url,
    buckets: bucketReport,
    tableCounts,
    needsSqlMigration,
    message,
  };
}
