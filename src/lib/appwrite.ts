import { Account, Client, Databases, ID } from 'appwrite';

export interface AppwriteClientConfig {
  configured: boolean;
  backendConfigured: boolean;
  endpoint: string;
  projectId: string;
  databaseId: string;
}

const ENV_ENDPOINT = (import.meta.env.VITE_APPWRITE_ENDPOINT as string | undefined)?.trim() || '';
const ENV_PROJECT_ID = (import.meta.env.VITE_APPWRITE_PROJECT_ID as string | undefined)?.trim() || '';
const ENV_DATABASE_ID = (import.meta.env.VITE_APPWRITE_DATABASE_ID as string | undefined)?.trim() || '';

let cachedConfig: AppwriteClientConfig | null = null;
let cachedConfigPromise: Promise<AppwriteClientConfig> | null = null;

export async function getAppwriteClientConfig(): Promise<AppwriteClientConfig> {
  if (ENV_PROJECT_ID && ENV_ENDPOINT) {
    return {
      configured: true,
      backendConfigured: Boolean(ENV_DATABASE_ID),
      endpoint: ENV_ENDPOINT,
      projectId: ENV_PROJECT_ID,
      databaseId: ENV_DATABASE_ID,
    };
  }
  if (cachedConfig) return cachedConfig;
  if (!cachedConfigPromise) {
    cachedConfigPromise = fetch('/api/public/appwrite-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: AppwriteClientConfig | null) => {
        const resolved: AppwriteClientConfig = data || {
          configured: false,
          backendConfigured: false,
          endpoint: 'https://cloud.appwrite.io/v1',
          projectId: '',
          databaseId: '',
        };
        cachedConfig = resolved;
        return resolved;
      })
      .catch(() => ({
        configured: false,
        backendConfigured: false,
        endpoint: 'https://cloud.appwrite.io/v1',
        projectId: '',
        databaseId: '',
      }));
  }
  return cachedConfigPromise;
}

export async function createAppwriteSdk(): Promise<{
  config: AppwriteClientConfig;
  client: Client;
  account: Account;
  databases: Databases;
} | null> {
  const cfg = await getAppwriteClientConfig();
  if (!cfg.configured || !cfg.projectId || !cfg.endpoint) {
    return null;
  }
  const client = new Client().setEndpoint(cfg.endpoint).setProject(cfg.projectId);
  return {
    config: cfg,
    client,
    account: new Account(client),
    databases: new Databases(client),
  };
}

export async function signInWithAppwriteEmail(email: string, password: string): Promise<string> {
  const sdk = await createAppwriteSdk();
  if (!sdk) {
    throw new Error('Appwrite is not configured. Add APPWRITE_PROJECT_ID and APPWRITE_ENDPOINT first.');
  }
  try {
    await sdk.account.deleteSession('current');
  } catch {
    // No existing Appwrite browser session
  }
  await sdk.account.createEmailPasswordSession(email, password);
  const jwt = await sdk.account.createJWT();
  return jwt.jwt;
}

export async function registerWithAppwriteEmail(payload: {
  name: string;
  email: string;
  password: string;
}): Promise<string> {
  const sdk = await createAppwriteSdk();
  if (!sdk) {
    throw new Error('Appwrite is not configured. Add APPWRITE_PROJECT_ID and APPWRITE_ENDPOINT first.');
  }
  await sdk.account.create(ID.unique(), payload.email, payload.password, payload.name);
  try {
    await sdk.account.deleteSession('current');
  } catch {
    // ignore
  }
  await sdk.account.createEmailPasswordSession(payload.email, payload.password);
  const jwt = await sdk.account.createJWT();
  return jwt.jwt;
}

export async function getActiveAppwriteJwt(): Promise<string | null> {
  const sdk = await createAppwriteSdk();
  if (!sdk) return null;
  try {
    await sdk.account.get();
    const jwt = await sdk.account.createJWT();
    return jwt.jwt;
  } catch {
    return null;
  }
}

export async function signOutAppwriteBrowser(): Promise<void> {
  const sdk = await createAppwriteSdk();
  if (!sdk) return;
  try {
    await sdk.account.deleteSession('current');
  } catch {
    // ignore if no active Appwrite session
  }
}
