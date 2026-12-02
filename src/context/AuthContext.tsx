import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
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
  hasRole: (...roles: UserRole[]) => boolean;
  isInternalStaff: boolean;
  getHomePath: (role?: UserRole) => string;
}

const ACTIVE_WORKSPACE_KEY = 'bcl_active_workspace_id';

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
    case 'TRANSPORTER_ADMIN':
      return '/transporter';
    case 'CLEARING_AGENT':
      return '/agency';
    case 'DRIVER':
      return '/driver';
    default:
      return '/';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [workspaces, setWorkspaces] = useState<WorkspacePersona[]>([]);
  const [branding, setBranding] = useState<BrandingInfo>(DEFAULT_BRANDING);
  const [providers, setProviders] = useState<ProviderStatus>(DEFAULT_PROVIDERS);
  const [supabaseConfig, setSupabaseConfig] = useState<SupabaseClientConfig>(DEFAULT_SUPABASE_CONFIG);
  const [allowDemoWorkspaces, setAllowDemoWorkspaces] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [loading, setLoading] = useState(true);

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
    try {
      // Fetch public runtime configuration and the current cookie session together.
      // Previously the session check waited for configuration and demo workspace queries.
      const [status, session] = await Promise.all([
        api.get<{
          needsSetup?: boolean;
          allowDemoWorkspaces?: boolean;
          branding?: BrandingInfo;
          providers?: ProviderStatus;
          supabase?: SupabaseClientConfig;
        }>('/auth/status'),
        api.get<AuthUser>('/auth/me').then((value) => ({ value, error: false as const }))
          .catch(() => ({ value: null, error: true as const })),
      ]);

      if (status.branding) setBranding(status.branding);
      if (status.providers) setProviders(status.providers);
      if (status.supabase) setSupabaseConfig(status.supabase);
      const demoAllowed = Boolean(status.allowDemoWorkspaces);
      const setupRequired = Boolean(status.needsSetup);
      setAllowDemoWorkspaces(demoAllowed);
      setNeedsSetup(setupRequired);

      // A valid existing session can enter immediately. Workspace choices load
      // in the background so they never delay the first screen.
      if (!session.error && session.value) {
        setUser(session.value);
        if (demoAllowed) void loadWorkspaces();
        else setWorkspaces([]);
        return;
      }
      setStoredToken(null);
      const wsList = demoAllowed ? await loadWorkspaces() : [];
      if (!demoAllowed) setWorkspaces([]);

      // 2. If a Supabase browser session is active, exchange its access token for a verified Bainz RBAC session
      if (status.supabase?.configured) {
        try {
          const accessToken = await getActiveSupabaseAccessToken();
          if (accessToken) {
            const exchanged = await api.post<{ token: string; user: AuthUser }>('/auth/supabase-exchange', {
              accessToken,
            });
            setStoredToken(exchanged.token);
            setUser(exchanged.user);
            return;
          }
        } catch {
          // fallback cleanly to seamless workspace entry if enabled
        }
      }

      // 3. Seamless workspace entry (when ALLOW_DEMO_WORKSPACES=true)
      if (demoAllowed) {
        let preferredId: string | null = null;
        try {
          preferredId = localStorage.getItem(ACTIVE_WORKSPACE_KEY);
        } catch {
          preferredId = null;
        }
        const validPreferred = wsList.find((w) => w.id === preferredId)?.id;
        const defaultId =
          validPreferred || wsList.find((w) => w.role === 'SUPER_ADMIN')?.id || wsList[0]?.id || 'ws-ops-hq';
        await switchWorkspace(defaultId);
        return;
      }

      setUser(null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, [loadWorkspaces, switchWorkspace]);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = async (email: string, password: string) => {
    disconnectRealtimeSocket();
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/login', { email, password });
    setStoredToken(res.token);
    setUser(res.user);
    return res.user;
  };

  const loginWithSupabase = async (email: string, password: string) => {
    disconnectRealtimeSocket();
    const { accessToken } = await signInWithSupabaseEmail(email, password);
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/supabase-exchange', { accessToken });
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
    setStoredToken(res.token);
    setUser(res.user);
    if (allowDemoWorkspaces) void loadWorkspaces();
    return { user: res.user, requiresEmailConfirmation: false };
  };

  const loginWithGoogle = async (nextPath?: string) => {
    disconnectRealtimeSocket();
    await signInWithSupabaseGoogle(nextPath);
  };

  const sendMagicLink = async (email: string) => {
    await sendSupabaseMagicLink(email);
  };

  const sendPasswordReset = async (email: string) => {
    await sendSupabasePasswordReset(email);
  };

  const completeSupabaseCallback = useCallback(async () => {
    disconnectRealtimeSocket();
    const result = await handleSupabaseAuthCallback();
    if (!result.accessToken) {
      throw new Error('No Supabase session returned from authentication callback.');
    }
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/supabase-exchange', {
      accessToken: result.accessToken,
    });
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
    setStoredToken(res.token);
    setUser(res.user);
    if (allowDemoWorkspaces) void loadWorkspaces();
    return res.user;
  };

  const logout = async () => {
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
