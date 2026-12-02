import { createClient, type EmailOtpType, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseClientConfig {
  configured: boolean;
  backendConfigured: boolean;
  storageConfigured: boolean;
  url: string;
  anonKey: string;
  googleEnabled: boolean;
  emailEnabled: boolean;
  buckets: {
    shipmentDocuments: string;
    transporterDocuments: string;
    podDeliveries: string;
    companyLogos: string;
  };
}

const DEFAULT_BUCKETS = {
  shipmentDocuments: 'shipment-documents',
  transporterDocuments: 'transporter-documents',
  podDeliveries: 'pod-deliveries',
  companyLogos: 'company-logos',
};

const ENV_URL = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) || '').trim().replace(/\/+$/, '');
const ENV_ANON_KEY = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || '').trim();

let cachedConfig: SupabaseClientConfig | null = null;
let cachedConfigPromise: Promise<SupabaseClientConfig> | null = null;
let cachedClient: { cacheKey: string; client: SupabaseClient } | null = null;

export function resetSupabaseClientCache(): void {
  cachedConfig = null;
  cachedConfigPromise = null;
}

export async function getSupabaseClientConfig(forceRefresh = false): Promise<SupabaseClientConfig> {
  if (!forceRefresh && cachedConfig) return cachedConfig;
  if (!forceRefresh && cachedConfigPromise) return cachedConfigPromise;

  const fallbackConfig: SupabaseClientConfig = {
    configured: Boolean(ENV_URL && ENV_ANON_KEY),
    backendConfigured: false,
    storageConfigured: false,
    url: ENV_URL,
    anonKey: ENV_ANON_KEY,
    googleEnabled: false,
    emailEnabled: Boolean(ENV_URL && ENV_ANON_KEY),
    buckets: DEFAULT_BUCKETS,
  };

  cachedConfigPromise = fetch('/api/public/supabase-config')
    .then(async (res) => (res.ok ? ((await res.json()) as Partial<SupabaseClientConfig>) : null))
    .then((data) => {
      const url = (data?.url || ENV_URL || '').trim().replace(/\/+$/, '');
      const anonKey = (data?.anonKey || ENV_ANON_KEY || '').trim();
      const resolved: SupabaseClientConfig = {
        configured: Boolean(url && anonKey),
        backendConfigured: Boolean(data?.backendConfigured),
        storageConfigured: Boolean(data?.storageConfigured),
        url,
        anonKey,
        googleEnabled: Boolean(data?.googleEnabled),
        emailEnabled: data?.emailEnabled !== undefined ? Boolean(data.emailEnabled) : Boolean(url && anonKey),
        buckets: data?.buckets || DEFAULT_BUCKETS,
      };
      cachedConfig = resolved;
      return resolved;
    })
    .catch(() => {
      cachedConfig = fallbackConfig;
      return fallbackConfig;
    });

  return cachedConfigPromise;
}

export async function getSupabaseBrowserClient(): Promise<{
  config: SupabaseClientConfig;
  client: SupabaseClient | null;
}> {
  const cfg = await getSupabaseClientConfig();
  if (!cfg.configured || !cfg.url || !cfg.anonKey) {
    return { config: cfg, client: null };
  }

  const cacheKey = `${cfg.url}::${cfg.anonKey.slice(-12)}`;
  if (!cachedClient || cachedClient.cacheKey !== cacheKey) {
    const client = createClient(cfg.url, cfg.anonKey, {
      auth: {
        flowType: 'pkce',
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 'bainz-supabase-auth',
      },
    });
    cachedClient = { cacheKey, client };
  }

  return { config: cfg, client: cachedClient.client };
}

export async function signInWithSupabaseEmail(email: string, password: string): Promise<{ accessToken: string }> {
  const { client } = await getSupabaseBrowserClient();
  if (!client) {
    throw new Error('Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in environment secrets.');
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error || !data.session?.access_token) {
    throw new Error(error?.message || 'Unable to sign in with Supabase Auth.');
  }

  return { accessToken: data.session.access_token };
}

export async function signUpWithSupabaseEmail(payload: {
  name: string;
  email: string;
  password: string;
  companyName?: string;
  phone?: string;
}): Promise<{ accessToken: string | null; requiresEmailConfirmation: boolean }> {
  const { client } = await getSupabaseBrowserClient();
  if (!client) {
    throw new Error('Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in environment secrets.');
  }

  const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : undefined;
  const { data, error } = await client.auth.signUp({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
    options: {
      emailRedirectTo: redirectTo,
      data: {
        name: payload.name.trim(),
        full_name: payload.name.trim(),
        phone: payload.phone?.trim() || undefined,
        companyName: payload.companyName?.trim() || undefined,
      },
    },
  });

  if (error) {
    throw new Error(error.message);
  }

  if (data.session?.access_token) {
    return { accessToken: data.session.access_token, requiresEmailConfirmation: false };
  }

  return { accessToken: null, requiresEmailConfirmation: true };
}

export async function signInWithSupabaseGoogle(nextPath?: string): Promise<void> {
  const { client } = await getSupabaseBrowserClient();
  if (!client) {
    throw new Error('Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in environment secrets.');
  }

  const callbackUrl = new URL('/auth/callback', window.location.origin);
  if (nextPath && nextPath.startsWith('/')) {
    callbackUrl.searchParams.set('next', nextPath);
  }

  const { error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: callbackUrl.toString(),
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function sendSupabaseMagicLink(email: string): Promise<void> {
  const { client } = await getSupabaseBrowserClient();
  if (!client) {
    throw new Error('Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in environment secrets.');
  }

  const { error } = await client.auth.signInWithOtp({
    email: email.trim().toLowerCase(),
    options: {
      emailRedirectTo: `${window.location.origin}/auth/callback`,
    },
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function sendSupabasePasswordReset(email: string): Promise<void> {
  const { client } = await getSupabaseBrowserClient();
  if (!client) {
    throw new Error('Supabase Auth is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY in environment secrets.');
  }

  const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
    redirectTo: `${window.location.origin}/auth/callback?type=recovery`,
  });

  if (error) {
    throw new Error(error.message);
  }
}

export async function updateSupabasePassword(newPassword: string): Promise<void> {
  const { client } = await getSupabaseBrowserClient();
  if (!client) {
    throw new Error('Supabase Auth is not configured.');
  }
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) {
    throw new Error(error.message);
  }
}

export async function handleSupabaseAuthCallback(): Promise<{
  accessToken: string | null;
  type: string | null;
  nextPath: string | null;
}> {
  const { client } = await getSupabaseBrowserClient();
  if (!client) {
    throw new Error('Supabase Auth is not configured.');
  }

  const search = new URLSearchParams(window.location.search);
  const hashRaw = window.location.hash.startsWith('#') ? window.location.hash.slice(1) : window.location.hash;
  const hash = new URLSearchParams(hashRaw);

  const errMsg =
    search.get('error_description') ||
    hash.get('error_description') ||
    search.get('error') ||
    hash.get('error');
  if (errMsg) {
    throw new Error(errMsg.replace(/\+/g, ' '));
  }

  const type = search.get('type') || hash.get('type');
  const nextRaw = search.get('next');
  const nextPath = nextRaw && nextRaw.startsWith('/') && !nextRaw.startsWith('//') ? nextRaw : null;

  const code = search.get('code');
  if (code) {
    const { data, error } = await client.auth.exchangeCodeForSession(code);
    if (error) throw new Error(error.message);
    return {
      accessToken: data.session?.access_token ?? null,
      type,
      nextPath,
    };
  }

  const tokenHash = search.get('token_hash');
  if (tokenHash && type) {
    const { data, error } = await client.auth.verifyOtp({
      token_hash: tokenHash,
      type: type as EmailOtpType,
    });
    if (error) throw new Error(error.message);
    return {
      accessToken: data.session?.access_token ?? null,
      type,
      nextPath,
    };
  }

  const hashAccessToken = hash.get('access_token');
  const hashRefreshToken = hash.get('refresh_token');
  if (hashAccessToken && hashRefreshToken) {
    const { data, error } = await client.auth.setSession({
      access_token: hashAccessToken,
      refresh_token: hashRefreshToken,
    });
    if (error) throw new Error(error.message);
    return {
      accessToken: data.session?.access_token ?? null,
      type,
      nextPath,
    };
  }

  const { data } = await client.auth.getSession();
  return {
    accessToken: data.session?.access_token ?? null,
    type,
    nextPath,
  };
}

export async function getActiveSupabaseAccessToken(): Promise<string | null> {
  try {
    const { client } = await getSupabaseBrowserClient();
    if (!client) return null;
    const { data } = await client.auth.getSession();
    return data.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export async function signOutSupabaseBrowser(): Promise<void> {
  try {
    const { client } = await getSupabaseBrowserClient();
    if (!client) return;
    await client.auth.signOut();
  } catch {
    // ignore sign-out error when browser has no active Supabase session
  }
}
