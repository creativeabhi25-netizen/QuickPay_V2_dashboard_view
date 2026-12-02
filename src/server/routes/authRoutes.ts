import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.ts';
import {
  generateSecretHex,
  provisionDefaultProvidersForMerchant,
  seedMerchantSampleTransactions,
} from '../db/seed.ts';
import {
  generateSessionToken,
  hashPassword,
  hashToken,
  verifyEnvPasscode,
  verifyPassword,
} from '../auth/crypto.ts';
import {
  type AuthenticatedRequest,
  getPermissionsForRole,
  requireAuth,
} from '../auth/middleware.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { writeAuditLog } from '../services/auditService.ts';
import type { RoleCode } from '../../shared/types.ts';

export const authRouter = Router();

const authLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 40,
  keyPrefix: 'auth',
});

const registerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  companyName: z.string().trim().min(2).max(120),
  businessType: z
    .enum([
      'D2C Brand & E-Commerce',
      'Startup / Digital-First',
      'NBFC & Lending Collections',
      'Enterprise Merchant',
      'Education & Digital Services',
      'Retail & High-Volume Business',
    ])
    .optional()
    .default('D2C Brand & E-Commerce'),
  seedSampleData: z.boolean().optional().default(true),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(1).max(128),
});

const claimSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
});

function createSessionForUser(params: {
  userId: string;
  roleCode: RoleCode;
  merchantId: string | null;
}): string {
  const db = getDb();
  const rawToken = generateSessionToken();
  const tokenHash = hashToken(rawToken);
  const now = new Date();
  const expires = new Date(now.getTime() + 12 * 3600_000);

  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, role_code, merchant_id, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(tokenHash, params.userId, params.roleCode, params.merchantId, expires.toISOString(), now.toISOString());

  return rawToken;
}

function resolvePlatformUserRole(email: string, storedPlatformRole: string | null): RoleCode {
  if (storedPlatformRole) return storedPlatformRole as RoleCode;
  const db = getDb();
  const mapRow = db
    .prepare("SELECT value FROM platform_settings WHERE key = 'platform_admin_role_map'")
    .get() as { value: string } | undefined;
  const roleMap = mapRow ? (JSON.parse(mapRow.value) as Record<string, RoleCode>) : {};
  return roleMap[email] ?? 'super_admin';
}

authRouter.get('/auth/setup-status', (_req, res) => {
  const db = getDb();
  const envPasscode = (process.env.PLATFORM_ADMIN_PASSCODE || '').trim();
  const rows = db
    .prepare(
      `SELECT u.email, u.full_name, u.password_hash, u.is_platform_admin, u.platform_role,
              COALESCE(mu.role_code, u.platform_role, 'super_admin') as role_code,
              m.name as merchant_name
       FROM users u
       LEFT JOIN merchant_users mu ON mu.user_id = u.id AND mu.status = 'active'
       LEFT JOIN merchants m ON m.id = mu.merchant_id
       WHERE u.email IN (
         'alex.morgan@quickpay.local',
         'priya.nair@quickpay.local',
         'kavita.desai@quickpay.local',
         'siddharth.verma@quickpay.local',
         'meera.iyer@quickpay.local',
         'arjun.kulkarni@quickpay.local',
         'ananya.sharma@ververetail.example',
         'rohan.mehta@ververetail.example',
         'dev.kapoor@ververetail.example',
         'vikram.rao@meridianfin.example'
       )
       ORDER BY u.is_platform_admin DESC, u.email ASC`
    )
    .all() as Array<{
    email: string;
    full_name: string;
    password_hash: string | null;
    is_platform_admin: number;
    platform_role: string | null;
    role_code: RoleCode;
    merchant_name: string | null;
  }>;

  const superAdminClaimed = rows.some(
    (r) => r.role_code === 'super_admin' && Boolean(r.password_hash)
  );

  res.json({
    platformAdminClaimed: superAdminClaimed,
    envPasscodeConfigured: Boolean(envPasscode),
    sandboxAccounts: rows.map((r) => ({
      email: r.email,
      fullName: r.full_name,
      roleCode:
        r.is_platform_admin === 1
          ? resolvePlatformUserRole(r.email, r.platform_role)
          : r.role_code,
      merchantName: r.merchant_name,
      claimed: Boolean(r.password_hash),
    })),
  });
});

authRouter.post('/auth/claim-account', authLimiter, (req, res) => {
  const parsed = claimSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Provide a valid email and a password of at least 8 characters.',
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  const userRow = db
    .prepare(
      `SELECT id, email, full_name, password_hash, status, is_platform_admin, platform_role
       FROM users WHERE email = ?`
    )
    .get(email) as
    | {
        id: string;
        email: string;
        full_name: string;
        password_hash: string | null;
        status: string;
        is_platform_admin: number;
        platform_role: string | null;
      }
    | undefined;

  if (!userRow) {
    res.status(404).json({ error: 'Account not found.' });
    return;
  }

  if (userRow.password_hash) {
    res.status(409).json({
      error: 'This account has already been claimed. Please sign in with your password.',
    });
    return;
  }

  const envPasscode = (process.env.PLATFORM_ADMIN_PASSCODE || '').trim();
  if (userRow.is_platform_admin === 1 && envPasscode) {
    if (!verifyEnvPasscode(parsed.data.password, envPasscode)) {
      res.status(403).json({
        error: 'Platform administrator passcode does not match configured environment secret.',
      });
      return;
    }
  }

  const passwordHash = hashPassword(parsed.data.password);
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE users SET password_hash = ?, status = 'active', updated_at = ?
     WHERE id = ? AND password_hash IS NULL`
  ).run(passwordHash, now, userRow.id);

  const membership = db
    .prepare(
      `SELECT mu.merchant_id, mu.role_code, m.name as merchant_name, m.merchant_code
       FROM merchant_users mu
       JOIN merchants m ON m.id = mu.merchant_id
       WHERE mu.user_id = ? AND mu.status = 'active'
       LIMIT 1`
    )
    .get(userRow.id) as
    | { merchant_id: string; role_code: RoleCode; merchant_name: string; merchant_code: string }
    | undefined;

  const roleCode: RoleCode =
    userRow.is_platform_admin === 1
      ? resolvePlatformUserRole(email, userRow.platform_role)
      : membership?.role_code ?? 'merchant_admin';

  const token = createSessionForUser({
    userId: userRow.id,
    roleCode,
    merchantId: membership?.merchant_id ?? null,
  });

  writeAuditLog({
    actorUserId: userRow.id,
    actorEmail: userRow.email,
    actorRole: roleCode,
    merchantId: membership?.merchant_id ?? null,
    action: 'auth.account_claimed',
    entityType: 'user',
    entityId: userRow.id,
    ipAddress: req.ip || '',
  });

  res.status(200).json({
    token,
    user: {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      roleCode,
      isPlatformAdmin: userRow.is_platform_admin === 1,
      merchantId: membership?.merchant_id ?? null,
      merchantName: membership?.merchant_name ?? null,
      merchantCode: membership?.merchant_code ?? null,
      permissions: getPermissionsForRole(roleCode),
    },
  });
});

authRouter.post('/auth/register', authLimiter, (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please check registration fields.',
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const userId = `usr_${crypto.randomBytes(7).toString('hex')}`;
  const orgId = `org_${crypto.randomBytes(6).toString('hex')}`;
  const merchantId = `mer_${crypto.randomBytes(6).toString('hex')}`;
  const slugBase = parsed.data.companyName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 24);
  const slug = `${slugBase || 'merchant'}-${crypto.randomBytes(2).toString('hex')}`;
  const merchantCode = `QP_${crypto.randomBytes(3).toString('hex').toUpperCase()}_SBX`;
  const passwordHash = hashPassword(parsed.data.password);

  db.exec('BEGIN;');
  try {
    db.prepare(
      `INSERT INTO users (id, email, full_name, password_hash, status, is_platform_admin, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', 0, ?, ?)`
    ).run(userId, email, parsed.data.fullName, passwordHash, now, now);

    db.prepare(
      `INSERT INTO organisations (id, name, slug, legal_name, industry, country, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'IN', 'active', ?)`
    ).run(orgId, parsed.data.companyName, slug, parsed.data.companyName, parsed.data.businessType, now);

    db.prepare(
      `INSERT INTO merchants
        (id, organisation_id, name, merchant_code, business_type, website_url, settlement_currency, onboarding_status, sandbox_enabled, support_email, webhook_url, webhook_secret, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, '', 'INR', 'pending_review', 1, ?, '', ?, ?, ?)`
    ).run(
      merchantId,
      orgId,
      parsed.data.companyName,
      merchantCode,
      parsed.data.businessType,
      email,
      `whsec_sbx_${generateSecretHex(16)}`,
      now,
      now
    );

    db.prepare(
      `INSERT INTO merchant_users (id, merchant_id, user_id, role_code, status, created_at)
       VALUES (?, ?, ?, 'merchant_owner', 'active', ?)`
    ).run(`mu_${crypto.randomBytes(6).toString('hex')}`, merchantId, userId, now);

    // Initialize 7-step onboarding dossier in draft
    db.prepare(
      `INSERT INTO merchant_onboarding_apps
        (id, merchant_id, current_step, status, legal_entity_name, brand_name, industry_category, rep_name, rep_email, submitted_by_user_id, created_at, updated_at)
       VALUES (?, ?, 1, 'draft', ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `onb_${crypto.randomBytes(6).toString('hex')}`,
      merchantId,
      parsed.data.companyName,
      parsed.data.companyName,
      parsed.data.businessType,
      parsed.data.fullName,
      email,
      userId,
      now,
      now
    );

    provisionDefaultProvidersForMerchant(db, merchantId, now);

    if (parsed.data.seedSampleData) {
      seedMerchantSampleTransactions(db, merchantId, userId, parsed.data.companyName);
    }

    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  const token = createSessionForUser({
    userId,
    roleCode: 'merchant_owner',
    merchantId,
  });

  writeAuditLog({
    actorUserId: userId,
    actorEmail: email,
    actorRole: 'merchant_owner',
    merchantId,
    action: 'merchant.self_registered',
    entityType: 'merchant',
    entityId: merchantId,
    ipAddress: req.ip || '',
  });

  res.status(201).json({
    token,
    user: {
      id: userId,
      email,
      fullName: parsed.data.fullName,
      roleCode: 'merchant_owner' as RoleCode,
      isPlatformAdmin: false,
      merchantId,
      merchantName: parsed.data.companyName,
      merchantCode,
      permissions: getPermissionsForRole('merchant_owner'),
    },
  });
});

authRouter.post('/auth/login', authLimiter, (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  const userRow = db
    .prepare(
      `SELECT id, email, full_name, password_hash, status, is_platform_admin, platform_role
       FROM users WHERE email = ?`
    )
    .get(email) as
    | {
        id: string;
        email: string;
        full_name: string;
        password_hash: string | null;
        status: string;
        is_platform_admin: number;
        platform_role: string | null;
      }
    | undefined;

  if (!userRow) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (userRow.status === 'disabled') {
    res.status(403).json({ error: 'Account has been disabled by an administrator.' });
    return;
  }

  const envPasscode = (process.env.PLATFORM_ADMIN_PASSCODE || '').trim();
  const isEnvOverrideValid =
    userRow.is_platform_admin === 1 &&
    Boolean(envPasscode) &&
    verifyEnvPasscode(parsed.data.password, envPasscode);

  if (!isEnvOverrideValid) {
    if (!userRow.password_hash) {
      res.status(401).json({
        error: 'Account password has not been claimed yet. Use the Activate / Claim option below.',
        needsClaim: true,
      });
      return;
    }
    if (!verifyPassword(parsed.data.password, userRow.password_hash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
  }

  const membership = db
    .prepare(
      `SELECT mu.merchant_id, mu.role_code, m.name as merchant_name, m.merchant_code, m.onboarding_status
       FROM merchant_users mu
       JOIN merchants m ON m.id = mu.merchant_id
       WHERE mu.user_id = ? AND mu.status = 'active'
       LIMIT 1`
    )
    .get(userRow.id) as
    | {
        merchant_id: string;
        role_code: RoleCode;
        merchant_name: string;
        merchant_code: string;
        onboarding_status: string;
      }
    | undefined;

  if (membership && membership.onboarding_status === 'suspended' && userRow.is_platform_admin !== 1) {
    res.status(403).json({ error: 'Merchant workspace is currently suspended.' });
    return;
  }

  const roleCode: RoleCode =
    userRow.is_platform_admin === 1
      ? resolvePlatformUserRole(email, userRow.platform_role)
      : membership?.role_code ?? 'merchant_admin';

  const token = createSessionForUser({
    userId: userRow.id,
    roleCode,
    merchantId: membership?.merchant_id ?? null,
  });

  writeAuditLog({
    actorUserId: userRow.id,
    actorEmail: userRow.email,
    actorRole: roleCode,
    merchantId: membership?.merchant_id ?? null,
    action: 'auth.login',
    entityType: 'user',
    entityId: userRow.id,
    ipAddress: req.ip || '',
  });

  res.json({
    token,
    user: {
      id: userRow.id,
      email: userRow.email,
      fullName: userRow.full_name,
      roleCode,
      isPlatformAdmin: userRow.is_platform_admin === 1,
      merchantId: membership?.merchant_id ?? null,
      merchantName: membership?.merchant_name ?? null,
      merchantCode: membership?.merchant_code ?? null,
      permissions: getPermissionsForRole(roleCode),
    },
  });
});

authRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

authRouter.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  if (req.sessionTokenHash) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(req.sessionTokenHash);
  }
  res.json({ ok: true });
});
