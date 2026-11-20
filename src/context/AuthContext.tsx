import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, disconnectRealtimeSocket, getStoredToken, setStoredToken } from '../lib/api';

export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'MANAGER' | 'OPERATOR' | 'VIEWER' | 'TRANSPORTER';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string | null;
  companyId?: string | null;
  companyName?: string | null;
  mustChangePassword?: boolean;
}

export interface CompanySettings {
  id?: string;
  companyName: string;
  logoUrl?: string | null;
  address?: string | null;
  phone?: string | null;
  secondaryPhone?: string | null;
  email?: string | null;
  website?: string | null;
  registrationNo?: string | null;
  tin?: string | null;
  defaultCurrency: string;
  timezone: string;
  dateFormat: string;
  defaultVatRate?: number;
  invoicePrefix?: string;
  nextInvoiceSeq?: number;
  trackingPrefix?: string;
  paymentInstructions?: string | null;
  invoiceTerms?: string | null;
  businessDocsNotes?: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  settings: CompanySettings;
  needsSetup: boolean;
  initializing: boolean;
  login: (email: string, password: string) => Promise<void>;
  setupInitialAdmin: (payload: { name: string; email: string; password: string; phone?: string }) => Promise<void>;
  logout: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshUser: () => Promise<void>;
  hasRole: (...roles: UserRole[]) => boolean;
  isAdmin: () => boolean;
  canManage: () => boolean;
  canOperate: () => boolean;
}

const DEFAULT_SETTINGS: CompanySettings = {
  companyName: 'Bainz Cargo & Logistics Ltd',
  defaultCurrency: 'UGX',
  timezone: 'Africa/Kampala',
  dateFormat: 'DD/MM/YYYY',
  defaultVatRate: 18,
  invoicePrefix: 'BCL-INV',
  trackingPrefix: 'BCL',
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [settings, setSettings] = useState<CompanySettings>(DEFAULT_SETTINGS);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [initializing, setInitializing] = useState(true);

  const refreshSettings = useCallback(async () => {
    try {
      const data = await api.get<CompanySettings>('/settings');
      if (data) setSettings(data);
    } catch {
      // Keep public branding defaults when unauthenticated
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const me = await api.get<AuthUser>('/auth/me');
      setUser(me);
    } catch {
      setUser(null);
      setStoredToken(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function boot() {
      try {
        const status = await api.get<{ needsSetup: boolean; branding: CompanySettings }>('/auth/status');
        if (!active) return;
        setNeedsSetup(status.needsSetup);
        if (status.branding) {
          setSettings((prev) => ({ ...prev, ...status.branding }));
        }
        if (!status.needsSetup && getStoredToken()) {
          try {
            const [me, fullSettings] = await Promise.all([
              api.get<AuthUser>('/auth/me'),
              api.get<CompanySettings>('/settings'),
            ]);
            if (!active) return;
            setUser(me);
            if (fullSettings) setSettings(fullSettings);
          } catch {
            setStoredToken(null);
            if (active) setUser(null);
          }
        }
      } finally {
        if (active) setInitializing(false);
      }
    }
    boot();
    return () => {
      active = false;
    };
  }, []);

  const login = async (email: string, password: string) => {
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/login', { email, password });
    setStoredToken(res.token);
    setUser(res.user);
    setNeedsSetup(false);
    await refreshSettings();
  };

  const setupInitialAdmin = async (payload: { name: string; email: string; password: string; phone?: string }) => {
    const res = await api.post<{ token: string; user: AuthUser }>('/auth/setup', payload);
    setStoredToken(res.token);
    setUser(res.user);
    setNeedsSetup(false);
    await refreshSettings();
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore network errors during logout
    }
    disconnectRealtimeSocket();
    setStoredToken(null);
    setUser(null);
  };

  const hasRole = (...roles: UserRole[]) => Boolean(user && roles.includes(user.role));
  const isAdmin = () => hasRole('SUPER_ADMIN', 'ADMIN');
  const canManage = () => hasRole('SUPER_ADMIN', 'ADMIN', 'MANAGER');
  const canOperate = () => hasRole('SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATOR');

  return (
    <AuthContext.Provider
      value={{
        user,
        settings,
        needsSetup,
        initializing,
        login,
        setupInitialAdmin,
        logout,
        refreshSettings,
        refreshUser,
        hasRole,
        isAdmin,
        canManage,
        canOperate,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
