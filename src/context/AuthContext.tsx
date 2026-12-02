import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { ApiError, apiClient } from '../lib/api.ts';
import {
  type AuthUser,
  PLATFORM_ROLE_CODES,
  type PlatformRoleCode,
  type RoleCode,
  type SetupStatus,
} from '../shared/types.ts';

export type AuthStatus = 'anonymous' | 'authenticating' | 'authenticated';

export interface RegisterMerchantPayload {
  fullName: string;
  email: string;
  password: string;
  companyName: string;
  businessType: string;
  seedSampleData: boolean;
}

export interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  authStatus: AuthStatus;
  isAuthenticated: boolean;
  isLoading: boolean;
  isPlatformAdmin: boolean;
  authError: string | null;
  clearAuthError: () => void;
  login: (email: string, password: string) => Promise<AuthUser>;
  claimAccount: (email: string, password: string) => Promise<AuthUser>;
  register: (payload: RegisterMerchantPayload) => Promise<AuthUser>;
  refreshSession: () => Promise<AuthUser | null>;
  fetchSetupStatus: () => Promise<SetupStatus>;
  logout: () => Promise<void>;
  hasRole: (role: RoleCode) => boolean;
  hasAnyRole: (roles: RoleCode[]) => boolean;
  hasPermission: (permission: string) => boolean;
  hasAllPermissions: (permissions: string[]) => boolean;
  canAccessMerchant: (merchantId: string) => boolean;
}

export function checkRole(user: AuthUser | null, role: RoleCode): boolean {
  return Boolean(user && user.roleCode === role);
}

export function checkAnyRole(user: AuthUser | null, roles: RoleCode[]): boolean {
  return Boolean(user && roles.includes(user.roleCode));
}

export function checkPermission(user: AuthUser | null, permission: string): boolean {
  return Boolean(user && user.permissions.includes(permission));
}

export function checkAllPermissions(user: AuthUser | null, permissions: string[]): boolean {
  return Boolean(user && permissions.every((perm) => user.permissions.includes(perm)));
}

export function checkTenantAccess(user: AuthUser | null, merchantId: string): boolean {
  if (!user) return false;
  if (user.isPlatformAdmin && PLATFORM_ROLE_CODES.includes(user.roleCode as PlatformRoleCode)) {
    return true;
  }
  return Boolean(user.merchantId && user.merchantId === merchantId);
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Security: session Bearer token and user state live strictly in React memory (never localStorage/sessionStorage).
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const authStatus: AuthStatus = isLoading
    ? 'authenticating'
    : token && user
    ? 'authenticated'
    : 'anonymous';

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<AuthUser> => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const res = await apiClient.post<{ token: string; user: AuthUser }>('/api/auth/login', {
        email,
        password,
      });
      setToken(res.token);
      setUser(res.user);
      return res.user;
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Authentication failed.';
      setAuthError(msg);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const claimAccount = useCallback(async (email: string, password: string): Promise<AuthUser> => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const res = await apiClient.post<{ token: string; user: AuthUser }>(
        '/api/auth/claim-account',
        { email, password }
      );
      setToken(res.token);
      setUser(res.user);
      return res.user;
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Account activation failed.';
      setAuthError(msg);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const register = useCallback(async (payload: RegisterMerchantPayload): Promise<AuthUser> => {
    setIsLoading(true);
    setAuthError(null);
    try {
      const res = await apiClient.post<{ token: string; user: AuthUser }>(
        '/api/auth/register',
        payload
      );
      setToken(res.token);
      setUser(res.user);
      return res.user;
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Registration failed.';
      setAuthError(msg);
      throw err;
    } finally {
      setIsLoading(false);
    }
  }, []);

  const refreshSession = useCallback(async (): Promise<AuthUser | null> => {
    if (!token) {
      setUser(null);
      return null;
    }
    setIsLoading(true);
    try {
      const res = await apiClient.get<{ user: AuthUser }>('/api/auth/me', token);
      setUser(res.user);
      setAuthError(null);
      return res.user;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setToken(null);
        setUser(null);
      }
      setAuthError(err instanceof ApiError ? err.message : 'Session validation failed.');
      return null;
    } finally {
      setIsLoading(false);
    }
  }, [token]);

  const fetchSetupStatus = useCallback(async (): Promise<SetupStatus> => {
    return apiClient.get<SetupStatus>('/api/auth/setup-status');
  }, []);

  const logout = useCallback(async () => {
    setIsLoading(true);
    try {
      if (token) {
        await apiClient.post('/api/auth/logout', {}, token);
      }
    } catch {
      // ignore network errors on logout
    } finally {
      setToken(null);
      setUser(null);
      setAuthError(null);
      setIsLoading(false);
    }
  }, [token]);

  const hasRole = useCallback((role: RoleCode) => checkRole(user, role), [user]);
  const hasAnyRole = useCallback((roles: RoleCode[]) => checkAnyRole(user, roles), [user]);
  const hasPermission = useCallback(
    (permission: string) => checkPermission(user, permission),
    [user]
  );
  const hasAllPermissions = useCallback(
    (permissions: string[]) => checkAllPermissions(user, permissions),
    [user]
  );
  const canAccessMerchant = useCallback(
    (merchantId: string) => checkTenantAccess(user, merchantId),
    [user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      authStatus,
      isAuthenticated: Boolean(token && user),
      isLoading,
      isPlatformAdmin: Boolean(
        user?.isPlatformAdmin && PLATFORM_ROLE_CODES.includes(user.roleCode as PlatformRoleCode)
      ),
      authError,
      clearAuthError,
      login,
      claimAccount,
      register,
      refreshSession,
      fetchSetupStatus,
      logout,
      hasRole,
      hasAnyRole,
      hasPermission,
      hasAllPermissions,
      canAccessMerchant,
    }),
    [
      user,
      token,
      authStatus,
      isLoading,
      authError,
      clearAuthError,
      login,
      claimAccount,
      register,
      refreshSession,
      fetchSetupStatus,
      logout,
      hasRole,
      hasAnyRole,
      hasPermission,
      hasAllPermissions,
      canAccessMerchant,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function RequireRole({
  roles,
  fallback = null,
  children,
}: {
  roles: RoleCode[];
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { isAuthenticated, hasAnyRole } = useAuth();
  if (!isAuthenticated || !hasAnyRole(roles)) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}

export function RequirePermission({
  permission,
  fallback = null,
  children,
}: {
  permission: string;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}) {
  const { isAuthenticated, hasPermission } = useAuth();
  if (!isAuthenticated || !hasPermission(permission)) {
    return <>{fallback}</>;
  }
  return <>{children}</>;
}
