import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, disconnectRealtimeSocket, setStoredToken } from '../lib/api';
import {
  getActiveSupabaseAccessToken,
  handleSupabaseAuthCallback,
  sendSupabaseMagicLink,
  sendSupabasePasswordReset,
  signInWithSupabaseEmail,
  signInWithSupabaseGoogle,
  signOutSupabaseBrowser,
  signUpWithSupabaseEmail,
  type SupabaseClientConfig,
} from '../lib/supabase';

export type UserRole =
  | 'SUPER_ADMIN'
  | 'MANAGEMENT'
  | 'OPERATIONS'
  | 'FINANCE'
  | 'CLEARING_AGENT'
  | 'TRANSPORTER_ADMIN'
  | 'DRIVER'
  | 'CUSTOMER';

export interface AuthUser {
  id: string;
  supabaseUserId?: string | null;
  name: string;
  email: string;
  role: UserRole;
  phone?: string | null;
  avatarUrl?: string | null;
  customerId?: string | null;
  customerName?: string | null;
  transporterId?: string | null;
  transporterName?: string | null;
  transporterVerificationStatus?: string | null;
  driverId?: string | null;
  clearingAgentId?: string | null;
  clearingAgentName?: string | null;
  mustChangePassword?: boolean;
}

export interface WorkspacePersona {
  id: string;
  name: string;
  role: UserRole;
  customerId?: string | null;
  customerName?: string | null;
  transporterId?: string | null;
  transporterName?: string | null;
  transporterVerificationStatus?: string | null;
  driverId?: string | null;
  driverProfileName?: string | null;
  clearingAgentId?: string | null;
  clearingAgentName?: string | null;
}

export interface BrandingInfo {
  companyName: string;
  logoUrl?: string | null;
  defaultCurrency: string;
  timezone: string;
  dateFormat: string;
}

export interface ProviderStatus {
  emailConfigured: boolean;
  smsConfigured: boolean;
  whatsappConfigured: boolean;
  supabaseUrlConfigured: boolean;
  supabaseAuthConfigured: boolean;
  supabaseDatabaseConfigured: boolean;
  supabaseStorageConfigured: boolean;
}

export interface SupabaseRegistrationResult {
  user: AuthUser | null;
  requiresEmailConfirmation: boolean;
}

interface AuthContextValue {
  user: AuthUser | null;
  workspaces: WorkspacePersona[];
  branding: BrandingInfo;
  providers: ProviderStatus;
  supabaseConfig: SupabaseClientConfig;
  allowDemoWorkspaces: boolean;
  needsSetup: boolean;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  loginWithSupabase: (email: string, password: string) => Promise<AuthUser>;
  registerWithSupabase: (payload: {
    name: string;
    email: string;
    password: string;
    companyName?: string;
    phone?: string;
    city?: string;
    country?: string;
  }) => Promise<SupabaseRegistrationResult>;
  loginWithGoogle: (nextPath?: string) => Promise<void>;
  sendMagicLink: (email: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  completeSupabaseCallback: () => Promise<{ user: AuthUser; type: string | null; nextPath: string | null }>;
  setupInitialAdmin: (payload: { name: string; email: string; password: string; phone?: string }) => Promise<AuthUser>;
  registerCustomer: (payload: {
    companyName: string;
    name: string;
    email: string;
    phone: string;
    password: string;
    city?: string;
    country?: string;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  switchWorkspace: (userId: string) => Promise<AuthUser>;
  createQuickCustomer: (payload: {
    companyName: string;
    name: string;
    phone: string;
    email?: string;
    city?: string;
    country?: string;
    address?: string;
  }) => Promise<AuthUser>;
  createQuickTransporter: (payload: {
    businessName: string;
    name: string;
    phone: string;
    country?: string;
    operatingRegions?: string;
  }) => Promise<AuthUser>;
  createQuickAgency: (payload: {
    companyName: string;
    name: string;
    phone: string;
    country?: string;
    borderPosts?: string;
  }) => Promise<AuthUser>;
  refreshSession: () => Promise<void>;
  enterOperationsWorkspace: () => Promise<AuthUser>;
  hasRole: (...roles: UserRole[]) => boolean;
  isInternalStaff: boolean;
  getHomePath: (role?: UserRole) => string;
}

const ACTIVE_WORKSPACE_KEY = 'bcl_active_workspace_id';
const EXPLICIT_LOGOUT_KEY = 'bcl_explicit_logout';

function isExplicitlySignedOut(): boolean {
  try {
    return typeof window !== 'undefined' && window.sessionStorage.getItem(EXPLICIT_LOGOUT_KEY) === '1';
  } catch {
    return false;
  }
}

function setExplicitSignedOut(flag: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    if (flag) window.sessionStorage.setItem(EXPLICIT_LOGOUT_KEY, '1');
    else window.sessionStorage.removeItem(EXPLICIT_LOGOUT_KEY);
  } catch {
    // ignore storage restrictions
  }
}

const DEFAULT_BRANDING: BrandingInfo = {
  companyName: 'Bainz Cargo & Logistics Ltd',
  logoUrl: null,
  defaultCurrency: 'UGX',
  timezone: 'Africa/Kampala',
  dateFormat: 'DD/MM/YYYY',
};

const DEFAULT_PROVIDERS: ProviderStatus = {
  emailConfigured: false,
  smsConfigured: false,
  whatsappConfigured: false,
  supabaseUrlConfigured: false,
  supabaseAuthConfigured: false,
  supabaseDatabaseConfigured: false,
  supabaseStorageConfigured: false,
};

const DEFAULT_SUPABASE_CONFIG: SupabaseClientConfig = {
  configured: false,
  backendConfigured: false,
  storageConfigured: false,
  url: '',
  anonKey: '',
  googleEnabled: false,
  emailEnabled: false,
  buckets: {
    shipmentDocuments: 'shipment-documents',
    transporterDocuments: 'transporter-documents',
    podDeliveries: 'pod-deliveries',
    companyLogos: 'company-logos',
  },
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function getHomePathForRole(role?: UserRole | null): string {
  switch (role) {
    case 'CUSTOMER':
      return '/customer';
    case 'DRIVER':
      return '/driver';
    case 'CLEARING_AGENT':
      return '/shipments';
    case 'TRANSPORTER_ADMIN':
      return '/procurement';
    default:
      return '/operations';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspacePersona[]>([]);
  const [branding, setBranding] = useState<BrandingInfo>(DEFAULT_BRANDING);
  const [providers, setProviders] = useState<ProviderStatus>(DEFAULT_PROVIDERS);
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseClientConfig>(DEFAULT_SUPABASE_CONFIG);
  const [allowDemoWorkspaces, setAllowDemoWorkspaces] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(true);
  // Prevent the initial session probe from overwriting a sign-in that completes while it is in flight.
  const authMutationVersion = useRef(0);

  const loadWorkspaces = useCallback(async () => {
    try {
      const ws = await api.get<{ data: WorkspacePersona[] }>('/auth/workspaces');
      setWorkspaces(ws.data || []);
      return ws.data || [];
    } catch {
      setWorkspaces([]);
      return [];
    }
  }, []);

  const switchWorkspace = useCallback(async (userId: string) => {
    disconnectRealtimeSocket();
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/switch-workspace', { userId });
    setExplicitSignedOut(false);
    setStoredToken(res.token);
    try {
      localStorage.setItem(ACTIVE_WORKSPACE_KEY, res.user.id);
    } catch {
      // ignore storage restrictions
    }
    setUser(res.user);
    return res.user;
  }, []);

  const refreshSession = useCallback(async () => {
    const requestVersion = authMutationVersion.current;
    try {
      // Load account configuration and the current authenticated session independently.
      const [statusResult, sessionResult] = await Promise.all([
        api.get<{
          needsSetup?: boolean;
          allowDemoWorkspaces?: boolean;
          branding?: BrandingInfo;
          providers?: ProviderStatus;
          supabase?: SupabaseClientConfig;
        }>('/auth/status').then((value) => ({ value, error: false as const }))
          .catch(() => ({ value: null, error: true as const })),
        api.get<AuthUser>('/auth/me').then((value) => ({ value, error: false as const }))
          .catch(() => ({ value: null, error: true as const })),
      ]);

      if (requestVersion !== authMutationVersion.current) return;

      const status = statusResult.value;
      if (status) {
        if (status.branding) setBranding(status.branding);
        if (status.providers) setProviders(status.providers);
        if (status.supabase) setSupabaseConfig(status.supabase);
        const demoAllowed = Boolean(status.allowDemoWorkspaces);
        setAllowDemoWorkspaces(demoAllowed);
        setNeedsSetup(Boolean(status.needsSetup));
        if (demoAllowed) void loadWorkspaces();
        else setWorkspaces([]);
      }

      // A valid existing session takes priority and opens immediately.
      if (!sessionResult.error && sessionResult.value) {
        setExplicitSignedOut(false);
        setUser(sessionResult.value);
        return;
      }
      setStoredToken(null);

      // Exchange a verified cloud browser session when one is available.
      if (status?.supabase?.configured) {
        try {
          const accessToken = await getActiveSupabaseAccessToken();
          if (accessToken) {
            if (requestVersion !== authMutationVersion.current) return;
            const exchanged = await api.post<{ token: string; user: AuthUser }>('/auth/supabase-exchange', {
              accessToken,
            });
            if (requestVersion !== authMutationVersion.current) return;
            setExplicitSignedOut(false);
            setStoredToken(exchanged.token);
            setUser(exchanged.user);
            return;
          }
        } catch {
          // continue to default workspace entry if applicable
        }
      }

      // Never bootstrap a public browsing session over an authentication flow.
      // In particular, /admin must remain a clean entry point for privileged sign-in,
      // and /auth/callback must finish exchanging the provider session first.
      const currentPath = typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '') || '/' : '/';
      const onAuthenticationRoute = ['/login', '/admin', '/auth/callback'].includes(currentPath);
      if (!onAuthenticationRoute && !isExplicitlySignedOut()) {
        try {
          const opsSession = await api.post<{ token: string; user: AuthUser }>('/auth/public-session');
          if (requestVersion !== authMutationVersion.current) return;
          setExplicitSignedOut(false);
          setStoredToken(opsSession.token);
          setUser(opsSession.user);
          return;
        } catch {
          // fall through to unauthenticated state
        }
      }

      if (requestVersion !== authMutationVersion.current) return;
      setUser(null);
      setWorkspaces([]);
    } catch {
      if (requestVersion === authMutationVersion.current) setUser(null);
    } finally {
      setLoading(false);
    }
  }, [loadWorkspaces]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const enterOperationsWorkspace = useCallback(async () => {
    disconnectRealtimeSocket();
    setExplicitSignedOut(false);
    const publicSession = await api.post<{ token: string; user: AuthUser }>('/auth/public-session');
    setStoredToken(publicSession.token);
    setUser(publicSession.user);
    return publicSession.user;
  }, []);

  const login = async (email: string, password: string) => {
    authMutationVersion.current += 1;
    disconnectRealtimeSocket();
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/login', { email, password });
    setExplicitSignedOut(false);
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const loginWithSupabase = async (email: string, password: string) => {
    authMutationVersion.current += 1;
    disconnectRealtimeSocket();
    const { accessToken } = await signInWithSupabaseEmail(email, password);
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/supabase-exchange', { accessToken });
    setExplicitSignedOut(false);
    setStoredToken(res.token);
    setUser(res.user);
    if (allowDemoWorkspaces) void loadWorkspaces();
    return res.user;
  };

  const registerWithSupabase = async (payload: {
    name: string;
    email: string;
    password: string;
    companyName?: string;
    phone?: string;
    city?: string;
    country?: string;
  }): Promise<SupabaseRegistrationResult> => {
    disconnectRealtimeSocket();
    const signup = await signUpWithSupabaseEmail({
      name: payload.name,
      email: payload.email,
      password: payload.password,
      companyName: payload.companyName,
      phone: payload.phone,
    });

    if (signup.requiresEmailConfirmation || !signup.accessToken) {
      return { user: null, requiresEmailConfirmation: true };
    }

    const res = await api.post<{ token: string; user: AuthUser }>('/auth/supabase-exchange', {
      accessToken: signup.accessToken,
      companyName: payload.companyName,
      phone: payload.phone,
      city: payload.city,
      country: payload.country,
    });
    setExplicitSignedOut(false);
    setStoredToken(res.token);
    setUser(res.user);
    if (allowDemoWorkspaces) void loadWorkspaces();
    return { user: res.user, requiresEmailConfirmation: false };
  };

  const loginWithGoogle = async (nextPath?: string) => {
    authMutationVersion.current += 1;
    disconnectRealtimeSocket();
    setExplicitSignedOut(false);
    await signInWithSupabaseGoogle(nextPath);
  };

  const sendMagicLink = async (email: string) => {
    await sendSupabaseMagicLink(email);
  };

  const sendPasswordReset = async (email: string) => {
    await sendSupabasePasswordReset(email);
  };

  const completeSupabaseCallback = useCallback(async () => {
    authMutationVersion.current += 1;
    disconnectRealtimeSocket();
    const result = await handleSupabaseAuthCallback();
    if (!result.accessToken) {
      throw new Error('No active session was returned from the authentication callback.');
    }
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/supabase-exchange', {
      accessToken: result.accessToken,
    });
    setExplicitSignedOut(false);
    setStoredToken(res.token);
    setNeedsSetup(false);
    setUser(res.user);
    if (allowDemoWorkspaces) void loadWorkspaces();
    return {
      user: res.user,
      type: result.type,
      nextPath: result.nextPath,
    };
  }, [allowDemoWorkspaces, loadWorkspaces]);

  const setupInitialAdmin = async (payload: { name: string; email: string; password: string; phone?: string }) => {
    disconnectRealtimeSocket();
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/setup', payload);
    setExplicitSignedOut(false);
    setStoredToken(res.token);
    setNeedsSetup(false);
    setUser(res.user);
    if (allowDemoWorkspaces) void loadWorkspaces();
    return res.user;
  };

  const registerCustomer = async (payload: {
    companyName: string;
    name: string;
    email: string;
    phone: string;
    password: string;
    city?: string;
    country?: string;
  }) => {
    disconnectRealtimeSocket();
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/register-customer', payload);
    setExplicitSignedOut(false);
    setStoredToken(res.token);
    setUser(res.user);
    if (allowDemoWorkspaces) void loadWorkspaces();
    return res.user;
  };

  const logout = async () => {
    authMutationVersion.current += 1;
    setExplicitSignedOut(true);
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore network error while clearing local session state
    }
    await signOutSupabaseBrowser();
    disconnectRealtimeSocket();
    setStoredToken(null);
    try {
      localStorage.removeItem(ACTIVE_WORKSPACE_KEY);
    } catch {
      // ignore
    }
    setUser(null);
  };

  const createQuickCustomer = async (payload: {
    companyName: string;
    name: string;
    phone: string;
    email?: string;
    city?: string;
    country?: string;
    address?: string;
  }) => {
    disconnectRealtimeSocket();
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/quick-customer', payload);
    setStoredToken(res.token);
    try {
      localStorage.setItem(ACTIVE_WORKSPACE_KEY, res.user.id);
    } catch {
      // ignore storage restrictions
    }
    setUser(res.user);
    if (allowDemoWorkspaces) void loadWorkspaces();
    return res.user;
  };

  const createQuickTransporter = async (payload: {
    businessName: string;
    name: string;
    phone: string;
    country?: string;
    operatingRegions?: string;
  }) => {
    disconnectRealtimeSocket();
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/quick-transporter', payload);
    setStoredToken(res.token);
    try {
      localStorage.setItem(ACTIVE_WORKSPACE_KEY, res.user.id);
    } catch {
      // ignore
    }
    setUser(res.user);
    if (allowDemoWorkspaces) void loadWorkspaces();
    return res.user;
  };

  const createQuickAgency = async (payload: {
    companyName: string;
    name: string;
    phone: string;
    country?: string;
    borderPosts?: string;
  }) => {
    disconnectRealtimeSocket();
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/quick-agency', payload);
    setStoredToken(res.token);
    try {
      localStorage.setItem(ACTIVE_WORKSPACE_KEY, res.user.id);
    } catch {
      // ignore
    }
    setUser(res.user);
    if (allowDemoWorkspaces) void loadWorkspaces();
    return res.user;
  };

  const hasRole = (...roles: UserRole[]) => Boolean(user && roles.includes(user.role));
  const isInternalStaff = Boolean(user && ['SUPER_ADMIN', 'MANAGEMENT', 'OPERATIONS', 'FINANCE'].includes(user.role));

  return (
    <AuthContext.Provider
      value={{
        user,
        workspaces,
        branding,
        providers,
        supabaseConfig,
        allowDemoWorkspaces,
        needsSetup,
        loading,
        login,
        loginWithSupabase,
        registerWithSupabase,
        loginWithGoogle,
        sendMagicLink,
        sendPasswordReset,
        completeSupabaseCallback,
        setupInitialAdmin,
        registerCustomer,
        logout,
        switchWorkspace,
        createQuickCustomer,
        createQuickTransporter,
        createQuickAgency,
        refreshSession,
        enterOperationsWorkspace,
        hasRole,
        isInternalStaff,
        getHomePath: getHomePathForRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
