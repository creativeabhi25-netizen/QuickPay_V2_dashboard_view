import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.ts';
import { generateSecretHex, provisionDefaultProvidersForMerchant } from '../db/seed.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requirePermission,
  requirePlatformAdmin,
} from '../auth/middleware.ts';
import { writeAuditLog } from '../services/auditService.ts';
import { mapTransactionRow } from '../services/paymentService.ts';

export const adminRouter = Router();

adminRouter.use('/admin', requireAuth, requirePlatformAdmin);

adminRouter.get('/admin/overview', (_req, res) => {
  const db = getDb();

  const merchantStats = db
    .prepare(
      `SELECT
         COUNT(*) as total_merchants,
         SUM(CASE WHEN onboarding_status = 'sandbox_active' THEN 1 ELSE 0 END) as active_merchants,
         SUM(CASE WHEN onboarding_status = 'pending_review' THEN 1 ELSE 0 END) as pending_merchants,
         SUM(CASE WHEN onboarding_status = 'suspended' THEN 1 ELSE 0 END) as suspended_merchants
       FROM merchants`
    )
    .get() as Record<string, number>;

  const txnStats = db
    .prepare(
      `SELECT
         COUNT(*) as total_txns,
         COALESCE(SUM(CASE WHEN status != 'failed' THEN amount_minor ELSE 0 END), 0) as total_volume_minor,
         SUM(CASE WHEN status IN ('captured', 'refunded', 'partially_refunded') THEN 1 ELSE 0 END) as succeeded_txns,
         SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_txns
       FROM transactions`
    )
    .get() as Record<string, number>;

  const providerSummary = db
    .prepare(
      `SELECT provider_code,
              COUNT(*) as txn_count,
              SUM(CASE WHEN status != 'failed' THEN 1 ELSE 0 END) as succeeded_count,
              COALESCE(SUM(CASE WHEN status != 'failed' THEN amount_minor ELSE 0 END), 0) as volume_minor
       FROM transactions
       GROUP BY provider_code`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    merchants: merchantStats,
    transactions: txnStats,
    providerSummary,
  });
});

adminRouter.get('/admin/merchants', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT m.*, o.name as organisation_name,
              (SELECT COUNT(*) FROM transactions t WHERE t.merchant_id = m.id) as txn_count,
              (SELECT COALESCE(SUM(t.amount_minor), 0) FROM transactions t WHERE t.merchant_id = m.id AND t.status != 'failed') as total_volume_minor
       FROM merchants m
       JOIN organisations o ON o.id = m.organisation_id
       ORDER BY m.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    merchants: rows.map((r) => ({
      id: r.id,
      organisationId: r.organisation_id,
      organisationName: r.organisation_name,
      name: r.name,
      merchantCode: r.merchant_code,
      businessType: r.business_type,
      websiteUrl: r.website_url,
      settlementCurrency: r.settlement_currency,
      onboardingStatus: r.onboarding_status,
      sandboxEnabled: Number(r.sandbox_enabled) === 1,
      supportEmail: r.support_email,
      webhookUrl: r.webhook_url,
      createdAt: r.created_at,
      txnCount: Number(r.txn_count),
      totalVolumeMinor: Number(r.total_volume_minor),
    })),
  });
});

adminRouter.post('/admin/merchants', requirePermission('onboarding:write'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    organisationName: z.string().trim().min(2).max(120),
    merchantName: z.string().trim().min(2).max(120),
    businessType: z.string().trim().min(2).max(120),
    supportEmail: z.string().trim().email(),
    settlementCurrency: z.enum(['INR', 'USD', 'EUR', 'GBP']).default('INR'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide valid organisation, merchant name, business type, and email.' });
    return;
  }

  const db = getDb();
  const now = new Date().toISOString();
  const orgId = `org_${crypto.randomBytes(6).toString('hex')}`;
  const merchantId = `mer_${crypto.randomBytes(6).toString('hex')}`;
  const slug = `${parsed.data.organisationName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20)}-${crypto.randomBytes(2).toString('hex')}`;
  const code = `QP_${crypto.randomBytes(3).toString('hex').toUpperCase()}_SBX`;

  db.exec('BEGIN;');
  try {
    db.prepare(
      `INSERT INTO organisations (id, name, slug, legal_name, industry, country, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'IN', 'active', ?)`
    ).run(orgId, parsed.data.organisationName, slug, parsed.data.organisationName, parsed.data.businessType, now);

    db.prepare(
      `INSERT INTO merchants
        (id, organisation_id, name, merchant_code, business_type, website_url, settlement_currency, onboarding_status, sandbox_enabled, support_email, webhook_url, webhook_secret, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, '', ?, 'sandbox_active', 1, ?, '', ?, ?, ?)`
    ).run(
      merchantId,
      orgId,
      parsed.data.merchantName,
      code,
      parsed.data.businessType,
      parsed.data.settlementCurrency,
      parsed.data.supportEmail,
      `whsec_sbx_${generateSecretHex(16)}`,
      now,
      now
    );

    provisionDefaultProvidersForMerchant(db, merchantId, now);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }

  writeAuditLog({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleCode,
    merchantId,
    action: 'admin.merchant_onboarded',
    entityType: 'merchant',
    entityId: merchantId,
    details: { merchantName: parsed.data.merchantName },
    ipAddress: req.ip || '',
  });

  res.status(201).json({ id: merchantId, merchantCode: code });
});

adminRouter.patch('/admin/merchants/:id', requirePermission('kyc:approve'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    onboardingStatus: z.enum(['pending_review', 'sandbox_active', 'suspended']).optional(),
    sandboxEnabled: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid merchant status update.' });
    return;
  }

  const db = getDb();
  const current = db.prepare('SELECT * FROM merchants WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!current) {
    res.status(404).json({ error: 'Merchant not found.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE merchants SET onboarding_status = ?, sandbox_enabled = ?, updated_at = ? WHERE id = ?`
  ).run(
    parsed.data.onboardingStatus ?? String(current.onboarding_status),
    parsed.data.sandboxEnabled !== undefined ? (parsed.data.sandboxEnabled ? 1 : 0) : Number(current.sandbox_enabled),
    now,
    req.params.id
  );

  writeAuditLog({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleCode,
    merchantId: String(req.params.id),
    action: 'admin.merchant_status_updated',
    entityType: 'merchant',
    entityId: String(req.params.id),
    details: parsed.data,
    ipAddress: req.ip || '',
  });

  res.json({ ok: true });
});

adminRouter.get('/admin/transactions', (req, res) => {
  const db = getDb();
  const merchantId = typeof req.query.merchantId === 'string' ? req.query.merchantId.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

  const conditions: string[] = [];
  const params: string[] = [];
  if (merchantId && merchantId !== 'all') {
    conditions.push('t.merchant_id = ?');
    params.push(merchantId);
  }
  if (status && status !== 'all') {
    conditions.push('t.status = ?');
    params.push(status);
  }

  const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT t.*, m.name as merchant_name
       FROM transactions t
       JOIN merchants m ON m.id = t.merchant_id
       ${whereSql}
       ORDER BY t.created_at DESC LIMIT 150`
    )
    .all(...params) as Array<Record<string, unknown>>;

  res.json({ transactions: rows.map(mapTransactionRow) });
});

adminRouter.get('/admin/users', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.status, u.is_platform_admin, u.platform_role, u.created_at,
              mu.role_code as merchant_role, mu.merchant_id, m.name as merchant_name
       FROM users u
       LEFT JOIN merchant_users mu ON mu.user_id = u.id
       LEFT JOIN merchants m ON m.id = mu.merchant_id
       ORDER BY u.is_platform_admin DESC, u.created_at DESC`
    )
    .all() as Array<Record<string, unknown>>;

  const mapRow = db
    .prepare("SELECT value FROM platform_settings WHERE key = 'platform_admin_role_map'")
    .get() as { value: string } | undefined;
  const roleMap = mapRow ? (JSON.parse(mapRow.value) as Record<string, string>) : {};

  res.json({
    users: rows.map((r) => ({
      id: r.id,
      email: r.email,
      fullName: r.full_name,
      status: r.status,
      isPlatformAdmin: Number(r.is_platform_admin) === 1,
      roleCode:
        Number(r.is_platform_admin) === 1
          ? r.platform_role || roleMap[String(r.email)] || 'super_admin'
          : r.merchant_role ?? 'merchant_admin',
      merchantId: r.merchant_id ?? null,
      merchantName: r.merchant_name ?? null,
      createdAt: r.created_at,
    })),
  });
});

adminRouter.patch('/admin/users/:id', requirePermission('users:manage'), (req: AuthenticatedRequest, res) => {

  const schema = z.object({
    status: z.enum(['active', 'disabled']),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user update.' });
    return;
  }

  if (req.params.id === req.user!.id && parsed.data.status === 'disabled') {
    res.status(400).json({ error: 'Cannot disable your own active administrator account.' });
    return;
  }

  const db = getDb();
  const info = db
    .prepare('UPDATE users SET status = ?, updated_at = ? WHERE id = ?')
    .run(parsed.data.status, new Date().toISOString(), String(req.params.id));

  if (info.changes === 0) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (parsed.data.status === 'disabled') {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.params.id);
  }

  writeAuditLog({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleCode,
    merchantId: null,
    action: 'admin.user_status_updated',
    entityType: 'user',
    entityId: String(req.params.id),
    details: parsed.data,
    ipAddress: req.ip || '',
  });

  res.json({ ok: true });
});

adminRouter.get('/admin/audit-logs', (req, res) => {
  const db = getDb();
  const merchantId = typeof req.query.merchantId === 'string' ? req.query.merchantId.trim() : '';
  const rows = merchantId && merchantId !== 'all'
    ? (db
        .prepare('SELECT * FROM audit_logs WHERE merchant_id = ? ORDER BY created_at DESC LIMIT 200')
        .all(merchantId) as Array<Record<string, unknown>>)
    : (db
        .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 200')
        .all() as Array<Record<string, unknown>>);

  res.json({
    logs: rows.map((l) => ({
      id: l.id,
      actorUserId: l.actor_user_id,
      actorEmail: l.actor_email,
      actorRole: l.actor_role,
      merchantId: l.merchant_id,
      action: l.action,
      entityType: l.entity_type,
      entityId: l.entity_id,
      detailsJson: l.details_json,
      ipAddress: l.ip_address,
      createdAt: l.created_at,
    })),
  });
});

adminRouter.get('/admin/early-access', (_req, res) => {
  const db = getDb();
  const requests = db
    .prepare('SELECT * FROM early_access_requests ORDER BY created_at DESC LIMIT 100')
    .all();
  const inquiries = db
    .prepare('SELECT * FROM contact_inquiries ORDER BY created_at DESC LIMIT 100')
    .all();
  res.json({ requests, inquiries });
});
