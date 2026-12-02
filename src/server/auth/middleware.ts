import type { NextFunction, Request, Response } from 'express';
import { getDb } from '../db/client.ts';
import {
  type AuthUser,
  PLATFORM_ROLE_CODES,
  type PlatformRoleCode,
  type RoleCode,
} from '../../shared/types.ts';
import { hashToken } from './crypto.ts';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  sessionTokenHash?: string;
}

export function isPlatformRole(roleCode: RoleCode): boolean {
  return PLATFORM_ROLE_CODES.includes(roleCode as PlatformRoleCode);
}

export function getPermissionsForRole(roleCode: RoleCode): string[] {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT p.code FROM permissions p
       JOIN role_permissions rp ON rp.permission_id = p.id
       JOIN roles r ON r.id = rp.role_id
       WHERE r.code = ?`
    )
    .all(roleCode) as Array<{ code: string }>;
  return rows.map((r) => r.code);
}

export function resolveUserFromToken(rawToken: string): { user: AuthUser; tokenHash: string } | null {
  const db = getDb();
  const tokenHash = hashToken(rawToken);
  const row = db
    .prepare(
      `SELECT s.token_hash, s.user_id, s.role_code, s.merchant_id, s.expires_at,
              u.email, u.full_name, u.status as user_status, u.is_platform_admin,
              m.name as merchant_name, m.merchant_code
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN merchants m ON m.id = s.merchant_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        token_hash: string;
        user_id: string;
        role_code: RoleCode;
        merchant_id: string | null;
        expires_at: string;
        email: string;
        full_name: string;
        user_status: string;
        is_platform_admin: number;
        merchant_name: string | null;
        merchant_code: string | null;
      }
    | undefined;

  if (!row) return null;
  if (row.user_status !== 'active') return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  const permissions = getPermissionsForRole(row.role_code);
  const platformUser = row.is_platform_admin === 1 && isPlatformRole(row.role_code);

  return {
    tokenHash,
    user: {
      id: row.user_id,
      email: row.email,
      fullName: row.full_name,
      roleCode: row.role_code,
      isPlatformAdmin: platformUser,
      merchantId: row.merchant_id,
      merchantName: row.merchant_name,
      merchantCode: row.merchant_code,
      permissions,
    },
  };
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Provide a valid Bearer token.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  const resolved = resolveUserFromToken(token);
  if (!resolved) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }

  req.user = resolved.user;
  req.sessionTokenHash = resolved.tokenHash;
  next();
}

export function requirePermission(permission: string) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!req.user.permissions.includes(permission)) {
      res.status(403).json({
        error: `Access denied. Missing required permission: ${permission}`,
      });
      return;
    }
    next();
  };
}

export function requireAnyPermission(permissions: string[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (!permissions.some((perm) => req.user!.permissions.includes(perm))) {
      res.status(403).json({
        error: `Access denied. Missing one of required permissions: ${permissions.join(', ')}`,
      });
      return;
    }
    next();
  };
}

export function requirePlatformAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!req.user.isPlatformAdmin || !isPlatformRole(req.user.roleCode)) {
    res.status(403).json({ error: 'QUICKPAY internal console privileges required.' });
    return;
  }
  next();
}

/**
 * Enforces strict tenant isolation:
 * - Merchant-scoped users can ONLY access their own authenticated merchantId.
 *   Any attempt to specify a different ?merchantId= returns 403 Forbidden.
 * - Authorized platform roles may optionally inspect a specific merchantId via query/header.
 */
export function resolveScopedMerchantId(
  req: AuthenticatedRequest,
  res: Response,
  requestedMerchantId?: string
): string | null {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return null;
  }

  if (req.user.isPlatformAdmin) {
    const target = requestedMerchantId || req.user.merchantId;
    if (!target) {
      res.status(400).json({ error: 'Specify a target merchantId for merchant-scoped operations.' });
      return null;
    }
    return target;
  }

  if (!req.user.merchantId) {
    res.status(403).json({ error: 'No merchant tenant assigned to this user.' });
    return null;
  }

  if (requestedMerchantId && requestedMerchantId !== req.user.merchantId) {
    res.status(403).json({
      error: 'Tenant isolation violation: cannot access another merchant account.',
    });
    return null;
  }

  return req.user.merchantId;
}
