import { Account, Client, Databases, ID, Query } from 'node-appwrite';

export interface AppwritePublicConfig {
  configured: boolean;
  backendConfigured: boolean;
  endpoint: string;
  projectId: string;
  databaseId: string;
}

export interface VerifiedAppwriteUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  emailVerification: boolean;
}

function readEnv() {
  const endpoint = (
    process.env.APPWRITE_ENDPOINT ||
    process.env.VITE_APPWRITE_ENDPOINT ||
    'https://cloud.appwrite.io/v1'
  ).trim();
  const projectId = (
    process.env.APPWRITE_PROJECT_ID ||
    process.env.VITE_APPWRITE_PROJECT_ID ||
    ''
  ).trim();
  const apiKey = (process.env.APPWRITE_API_KEY || '').trim();
  const databaseId = (
    process.env.APPWRITE_DATABASE_ID ||
    process.env.VITE_APPWRITE_DATABASE_ID ||
    ''
  ).trim();
  const shipmentsCollectionId = (
    process.env.APPWRITE_SHIPMENTS_COLLECTION_ID || 'shipments'
  ).trim();

  return { endpoint, projectId, apiKey, databaseId, shipmentsCollectionId };
}

export function getAppwritePublicConfig(): AppwritePublicConfig {
  const env = readEnv();
  return {
    configured: Boolean(env.projectId && env.endpoint),
    backendConfigured: Boolean(env.projectId && env.apiKey && env.databaseId),
    endpoint: env.endpoint,
    projectId: env.projectId,
    databaseId: env.databaseId,
  };
}

function getServerAdminClient(): Client | null {
  const env = readEnv();
  if (!env.endpoint || !env.projectId || !env.apiKey) return null;
  return new Client().setEndpoint(env.endpoint).setProject(env.projectId).setKey(env.apiKey);
}

/**
 * Cryptographically verifies an Appwrite session JWT by invoking Appwrite's Account.get()
 * endpoint using the caller-supplied JWT on an isolated per-request Client.
 */
export async function verifyAppwriteJwt(jwt: string): Promise<VerifiedAppwriteUser> {
  const env = readEnv();
  if (!env.projectId || !env.endpoint) {
    throw new Error('APPWRITE_NOT_CONFIGURED');
  }
  const cleanJwt = jwt.trim();
  if (!cleanJwt || cleanJwt.length < 16) {
    throw new Error('APPWRITE_INVALID_JWT');
  }
  const userClient = new Client().setEndpoint(env.endpoint).setProject(env.projectId).setJWT(cleanJwt);
  const account = new Account(userClient);
  const profile = await account.get();
  if (!profile || !profile.email) {
    throw new Error('APPWRITE_PROFILE_INCOMPLETE');
  }
  return {
    id: profile.$id,
    name: profile.name || profile.email.split('@')[0],
    email: profile.email.toLowerCase(),
    phone: profile.phone || undefined,
    emailVerification: Boolean(profile.emailVerification),
  };
}

export async function checkAppwriteBackendHealth(): Promise<{
  configured: boolean;
  backendConfigured: boolean;
  reachable: boolean;
  endpoint: string;
  projectId: string;
  databaseId: string;
  message: string;
}> {
  const pub = getAppwritePublicConfig();
  if (!pub.configured) {
    return {
      ...pub,
      reachable: false,
      message: 'Set APPWRITE_PROJECT_ID and APPWRITE_ENDPOINT to enable Appwrite authentication.',
    };
  }
  const client = getServerAdminClient();
  if (!client) {
    return {
      ...pub,
      reachable: false,
      message: 'Appwrite Auth configured; add APPWRITE_API_KEY and APPWRITE_DATABASE_ID for database mirroring.',
    };
  }
  try {
    const env = readEnv();
    const databases = new Databases(client);
    await databases.listDocuments(env.databaseId, env.shipmentsCollectionId, [Query.limit(1)]);
    return {
      ...pub,
      reachable: true,
      message: 'Appwrite Auth & Databases connected and reachable.',
    };
  } catch (err) {
    return {
      ...pub,
      reachable: false,
      message: err instanceof Error ? err.message : 'Appwrite database check failed.',
    };
  }
}

export interface ShipmentMirrorPayload {
  id: string;
  shipmentNumber: string;
  trackingNumber: string;
  customerId: string;
  shipmentMode: string;
  cargoScope: string;
  cargoDescription: string;
  originCity: string;
  originCountry: string;
  destCity: string;
  destCountry: string;
  status: string;
  agreedCustomerRevenue: number;
  currency: string;
}

/**
 * Mirrors newly created or updated shipments into Appwrite Databases when
 * APPWRITE_PROJECT_ID, APPWRITE_API_KEY, and APPWRITE_DATABASE_ID are configured.
 * Never blocks core SQLite transactions if Appwrite is unconfigured or offline.
 */
export async function syncShipmentToAppwrite(payload: ShipmentMirrorPayload): Promise<void> {
  const client = getServerAdminClient();
  const env = readEnv();
  if (!client || !env.databaseId) return;

  try {
    const databases = new Databases(client);
    const docId = payload.id.replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 36) || ID.unique();
    await databases.createDocument(env.databaseId, env.shipmentsCollectionId, docId, {
      shipmentId: payload.id,
      shipmentNumber: payload.shipmentNumber,
      trackingNumber: payload.trackingNumber,
      customerId: payload.customerId,
      shipmentMode: payload.shipmentMode,
      cargoScope: payload.cargoScope,
      cargoDescription: payload.cargoDescription,
      originCity: payload.originCity,
      originCountry: payload.originCountry,
      destCity: payload.destCity,
      destCountry: payload.destCountry,
      status: payload.status,
      agreedCustomerRevenue: payload.agreedCustomerRevenue,
      currency: payload.currency,
    });
  } catch (err) {
    console.warn('[appwrite] Non-blocking shipment sync skipped:', err instanceof Error ? err.message : err);
  }
}
