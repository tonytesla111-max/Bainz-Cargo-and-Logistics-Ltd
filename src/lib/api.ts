import { io, type Socket } from 'socket.io-client';

const LEGACY_TOKEN_KEY = 'bcl_auth_token';
let memoryToken: string | null = null;

export function getStoredToken(): string | null {
  return memoryToken;
}

export function setStoredToken(token: string | null): void {
  memoryToken = token || null;
  try {
    sessionStorage.removeItem(LEGACY_TOKEN_KEY);
    localStorage.removeItem(LEGACY_TOKEN_KEY);
  } catch {
    // ignore storage access errors
  }
}

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function request<T>(method: string, path: string, body?: unknown, isFormData = false): Promise<T> {
  const headers: Record<string, string> = {};
  const token = getStoredToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (!isFormData && body !== undefined) headers['Content-Type'] = 'application/json';

  // Bound startup and API waits so a stalled server cannot block the app forever.
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 12000);
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      credentials: 'include',
      signal: controller.signal,
      body: body === undefined ? undefined : isFormData ? (body as FormData) : JSON.stringify(body),
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiError(408, 'The server took too long to respond. Please try again.');
    }
    throw error;
  } finally {
    window.clearTimeout(timeoutId);
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/auth/login') && !path.startsWith('/public/')) {
      setStoredToken(null);
    }
    const msg = typeof data === 'object' && data && 'message' in data ? String((data as { message: string }).message) : `Request failed (${res.status})`;
    throw new ApiError(res.status, msg, data);
  }

  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>('GET', path),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, body),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, body),
  patch: <T>(path: string, body?: unknown) => request<T>('PATCH', path, body),
  delete: <T>(path: string) => request<T>('DELETE', path),
  upload: <T>(path: string, formData: FormData) => request<T>('POST', path, formData, true),
  async fetchAuthorizedBlobUrl(path: string): Promise<{ url: string; mimeType: string }> {
    const token = getStoredToken();
    const res = await fetch(`/api${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    });
    if (!res.ok) throw new ApiError(res.status, 'Unable to load authorized document');
    const blob = await res.blob();
    return { url: URL.createObjectURL(blob), mimeType: blob.type };
  },
};

export async function openAuthenticatedFile(apiPath: string, filename?: string): Promise<void> {
  const normalizedPath = apiPath.startsWith('/api/') ? apiPath.slice(4) : apiPath;
  const { url } = await api.fetchAuthorizedBlobUrl(normalizedPath);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  if (filename) anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

let socketInstance: Socket | null = null;

export function getRealtimeSocket(): Socket | null {
  const token = getStoredToken();
  const authPayload = token ? { token } : {};
  if (socketInstance && socketInstance.connected) return socketInstance;
  if (socketInstance) {
    socketInstance.auth = authPayload;
    socketInstance.connect();
    return socketInstance;
  }
  socketInstance = io({
    auth: authPayload,
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: 5,
  });
  return socketInstance;
}

export function disconnectRealtimeSocket(): void {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}
