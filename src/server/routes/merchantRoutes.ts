import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.ts';
import { generateSecretHex, seedMerchantSampleTransactions } from '../db/seed.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requirePermission,
  resolveScopedMerchantId,
} from '../auth/middleware.ts';
import { generateSandboxApiKey, hashPassword } from '../auth/crypto.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';
import { getProviderAdapter } from '../adapters/index.ts';
import { writeAuditLog } from '../services/auditService.ts';
import {
  executeSandboxPayment,
  mapAttemptRow,
  mapTransactionRow,
} from '../services/paymentService.ts';
import {
  evaluateDeterministicRouting,
  loadMerchantProviderConfigs,
  loadMerchantRoutingRules,
} from '../services/routingEngine.ts';
import {
  signWebhookPayload,
  validateWebhookTargetUrl,
  verifyWebhookSignature,
} from '../services/webhookService.ts';
import type { PaymentMethod, ProviderCode } from '../../shared/types.ts';

export const merchantRouter = Router();

const paymentLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: 'merchant_payments',
});

merchantRouter.use('/merchant', requireAuth);

function getQueryMerchantId(req: AuthenticatedRequest): string | undefined {
  return typeof req.query.merchantId === 'string' && req.query.merchantId.trim()
    ? req.query.merchantId.trim()
    : undefined;
}

function csvSafeCell(val: unknown): string {
  const s = String(val ?? '');
  const sanitized = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${sanitized.replace(/"/g, '""')}"`;
}

// 1. Overview & Analytics
merchantRouter.get('/merchant/overview', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const txns = db
    .prepare('SELECT * FROM transactions WHERE merchant_id = ? ORDER BY created_at DESC')
    .all(merchantId) as Array<Record<string, unknown>>;

  let totalVolumeMinor = 0;
  let capturedCount = 0;
  let failedCount = 0;
  let refundedCount = 0;
  let totalFeesMinor = 0;

  const byProvider: Record<
    string,
    { providerCode: string; count: number; succeeded: number; volumeMinor: number; feesMinor: number }
  > = {};
  const byMethod: Record<string, { method: string; count: number; volumeMinor: number }> = {};
  const dailyMap: Record<string, { date: string; volumeMinor: number; count: number; succeeded: number }> = {};

  for (const t of txns) {
    const amount = Number(t.amount_minor);
    const fee = Number(t.fee_minor);
    const status = String(t.status);
    const provider = String(t.provider_code);
    const method = String(t.payment_method);
    const dateKey = String(t.created_at).slice(0, 10);

    if (status === 'captured' || status === 'refunded' || status === 'partially_refunded') {
      totalVolumeMinor += amount;
      capturedCount += 1;
      totalFeesMinor += fee;
    } else if (status === 'failed') {
      failedCount += 1;
    }
    if (status === 'refunded' || status === 'partially_refunded') {
      refundedCount += 1;
    }

    if (!byProvider[provider]) {
      byProvider[provider] = { providerCode: provider, count: 0, succeeded: 0, volumeMinor: 0, feesMinor: 0 };
    }
    byProvider[provider].count += 1;
    if (status !== 'failed') {
      byProvider[provider].succeeded += 1;
      byProvider[provider].volumeMinor += amount;
      byProvider[provider].feesMinor += fee;
    }

    if (!byMethod[method]) {
      byMethod[method] = { method, count: 0, volumeMinor: 0 };
    }
    byMethod[method].count += 1;
    if (status !== 'failed') byMethod[method].volumeMinor += amount;

    if (!dailyMap[dateKey]) {
      dailyMap[dateKey] = { date: dateKey, volumeMinor: 0, count: 0, succeeded: 0 };
    }
    dailyMap[dateKey].count += 1;
    if (status !== 'failed') {
      dailyMap[dateKey].volumeMinor += amount;
      dailyMap[dateKey].succeeded += 1;
    }
  }

  const refundRow = db
    .prepare(
      "SELECT COALESCE(SUM(amount_minor), 0) as total_refunds FROM refunds WHERE merchant_id = ? AND status = 'succeeded'"
    )
    .get(merchantId) as { total_refunds: number };

  const settlementRow = db
    .prepare(
      `SELECT
         COALESCE(SUM(CASE WHEN status = 'settled' THEN net_amount_minor ELSE 0 END), 0) as settled_minor,
         COALESCE(SUM(CASE WHEN status != 'settled' THEN net_amount_minor ELSE 0 END), 0) as pending_minor
       FROM settlements WHERE merchant_id = ?`
    )
    .get(merchantId) as { settled_minor: number; pending_minor: number };

  const totalCount = txns.length;
  const successRate = totalCount > 0 ? Number(((capturedCount / totalCount) * 100).toFixed(1)) : 0;

  res.json({
    isSandboxDemo: true,
    metrics: {
      totalVolumeMinor,
      totalTransactions: totalCount,
      successfulTransactions: capturedCount,
      failedTransactions: failedCount,
      refundedTransactions: refundedCount,
      successRate,
      refundVolumeMinor: refundRow.total_refunds,
      totalFeesMinor,
      settledVolumeMinor: settlementRow.settled_minor,
      pendingSettlementMinor: settlementRow.pending_minor,
    },
    providerPerformance: Object.values(byProvider).map((p) => ({
      ...p,
      successRate: p.count > 0 ? Number(((p.succeeded / p.count) * 100).toFixed(1)) : 0,
    })),
    methodBreakdown: Object.values(byMethod),
    trends: Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date)),
    recentTransactions: txns.slice(0, 8).map(mapTransactionRow),
  });
});

// 2. Transactions & Sandbox Payments
merchantRouter.get('/merchant/transactions', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const provider = typeof req.query.provider === 'string' ? req.query.provider.trim() : '';
  const method = typeof req.query.method === 'string' ? req.query.method.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  const conditions = ['merchant_id = ?'];
  const params: Array<string | number> = [merchantId];

  if (status && status !== 'all') {
    conditions.push('status = ?');
    params.push(status);
  }
  if (provider && provider !== 'all') {
    conditions.push('provider_code = ?');
    params.push(provider);
  }
  if (method && method !== 'all') {
    conditions.push('payment_method = ?');
    params.push(method);
  }
  if (search) {
    conditions.push('(LOWER(id) LIKE ? OR LOWER(order_ref) LIKE ? OR LOWER(customer_ref) LIKE ? OR LOWER(provider_txn_id) LIKE ?)');
    const pattern = `%${search}%`;
    params.push(pattern, pattern, pattern, pattern);
  }

  const rows = db
    .prepare(`SELECT * FROM transactions WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT 200`)
    .all(...params) as Array<Record<string, unknown>>;

  res.json({ transactions: rows.map(mapTransactionRow) });
});

merchantRouter.get('/merchant/transactions/:id', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const txnRow = db
    .prepare('SELECT * FROM transactions WHERE id = ? AND merchant_id = ?')
    .get(req.params.id, merchantId) as Record<string, unknown> | undefined;

  if (!txnRow) {
    res.status(404).json({ error: 'Transaction not found for this merchant tenant.' });
    return;
  }

  const intentRow = db
    .prepare('SELECT * FROM payment_intents WHERE id = ? AND merchant_id = ?')
    .get(String(txnRow.payment_intent_id), merchantId) as Record<string, unknown> | undefined;

  const attempts = db
    .prepare('SELECT * FROM payment_attempts WHERE payment_intent_id = ? ORDER BY attempt_number ASC')
    .all(String(txnRow.payment_intent_id)) as Array<Record<string, unknown>>;

  const refunds = db
    .prepare('SELECT * FROM refunds WHERE transaction_id = ? AND merchant_id = ? ORDER BY created_at DESC')
    .all(String(txnRow.id), merchantId) as Array<Record<string, unknown>>;

  res.json({
    transaction: mapTransactionRow(txnRow),
    routingTrace: intentRow ? JSON.parse(String(intentRow.routing_reason_json)) : null,
    attempts: attempts.map(mapAttemptRow),
    refunds: refunds.map((r) => ({
      id: r.id,
      transactionId: r.transaction_id,
      merchantId: r.merchant_id,
      providerCode: r.provider_code,
      amountMinor: Number(r.amount_minor),
      currency: r.currency,
      reason: r.reason,
      status: r.status,
      providerRefundId: r.provider_refund_id,
      createdAt: r.created_at,
    })),
  });
});

const createPaymentSchema = z.object({
  idempotencyKey: z.string().trim().min(4).max(120),
  amountMinor: z.number().int().min(100).max(100_000_000),
  currency: z.enum(['INR', 'USD', 'EUR', 'GBP']).default('INR'),
  paymentMethod: z.enum(['upi', 'card', 'netbanking', 'wallet']),
  customerRef: z.string().trim().min(2).max(100),
  customerEmail: z.string().trim().email().optional().or(z.literal('')),
  orderRef: z.string().trim().min(2).max(100),
  description: z.string().trim().max(240).optional().default(''),
  simulateOutcome: z.enum(['auto', 'succeed', 'fail', 'timeout']).optional().default('auto'),
  simulatePrimaryFail: z.boolean().optional().default(false),
});

merchantRouter.post(
  '/merchant/payments',
  paymentLimiter,
  requirePermission('payments:write'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const parsed = createPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid sandbox payment request payload.',
        details: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const db = getDb();
    const result = executeSandboxPayment(db, {
      merchantId,
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      ...parsed.data,
      ipAddress: req.ip || '',
    });

    res.status(result.idempotentReplay ? 200 : 201).json(result);
  }
);

// 3. Payment Providers Configuration
merchantRouter.get('/merchant/providers', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const definitions = db.prepare('SELECT * FROM payment_providers ORDER BY display_name ASC').all() as Array<
    Record<string, unknown>
  >;
  const configs = loadMerchantProviderConfigs(db, merchantId);

  res.json({
    definitions: definitions.map((d) => ({
      id: d.id,
      code: d.code,
      displayName: d.display_name,
      category: d.category,
      adapterStatus: d.adapter_status,
      supportedMethods: JSON.parse(String(d.supported_methods_json)),
      supportedCurrencies: JSON.parse(String(d.supported_currencies_json)),
      baseFeeBps: Number(d.base_fee_bps),
      description: d.description,
    })),
    configurations: configs,
  });
});

const updateProviderSchema = z.object({
  isEnabled: z.boolean().optional(),
  priorityRank: z.number().int().min(1).max(20).optional(),
  healthStatus: z.enum(['operational', 'degraded', 'down']).optional(),
  feeBps: z.number().int().min(0).max(2000).optional(),
});

merchantRouter.patch(
  '/merchant/providers/:code',
  requirePermission('routing:write'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const code = String(req.params.code);
    const db = getDb();
    const provExists = db.prepare('SELECT code FROM payment_providers WHERE code = ?').get(code);
    if (!provExists) {
      res.status(400).json({ error: 'Unknown provider code.' });
      return;
    }

    const parsed = updateProviderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid provider configuration update.' });
      return;
    }

    const current = db
      .prepare('SELECT * FROM provider_configurations WHERE merchant_id = ? AND provider_code = ?')
      .get(merchantId, code) as Record<string, unknown> | undefined;

    if (!current) {
      res.status(404).json({ error: 'Provider configuration not found for this merchant.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE provider_configurations
       SET is_enabled = ?, priority_rank = ?, health_status = ?, fee_bps = ?, updated_at = ?
       WHERE merchant_id = ? AND provider_code = ?`
    ).run(
      parsed.data.isEnabled !== undefined ? (parsed.data.isEnabled ? 1 : 0) : Number(current.is_enabled),
      parsed.data.priorityRank ?? Number(current.priority_rank),
      parsed.data.healthStatus ?? String(current.health_status),
      parsed.data.feeBps ?? Number(current.fee_bps),
      now,
      merchantId,
      code
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId,
      action: 'provider_config.updated',
      entityType: 'provider_configuration',
      entityId: String(current.id),
      details: parsed.data,
      ipAddress: req.ip || '',
    });

    res.json({ configurations: loadMerchantProviderConfigs(db, merchantId) });
  }
);

// 4. Deterministic Routing Rules & Simulation
merchantRouter.get('/merchant/routing-rules', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;
  const db = getDb();
  res.json({ rules: loadMerchantRoutingRules(db, merchantId) });
});

const routingRuleSchema = z.object({
  name: z.string().trim().min(3).max(120),
  priorityOrder: z.number().int().min(1).max(100),
  isActive: z.boolean().default(true),
  paymentMethods: z.array(z.enum(['upi', 'card', 'netbanking', 'wallet'])).min(1),
  minAmountMinor: z.number().int().min(0),
  maxAmountMinor: z.number().int().min(100),
  targetProviderCode: z.string().trim().min(2).max(40),
  fallbackProviderCode: z.string().trim().min(2).max(40).nullable().optional(),
  preferenceMode: z.enum(['priority', 'cost', 'performance']).default('priority'),
  notes: z.string().trim().max(400).optional().default(''),
});

merchantRouter.post(
  '/merchant/routing-rules',
  requirePermission('routing:write'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const parsed = routingRuleSchema.safeParse(req.body);
    if (!parsed.success || parsed.data.maxAmountMinor < parsed.data.minAmountMinor) {
      res.status(400).json({ error: 'Invalid routing rule parameters.' });
      return;
    }

    const db = getDb();
    const id = `rule_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO routing_rules
        (id, merchant_id, name, priority_order, is_active, payment_methods_json, min_amount_minor, max_amount_minor, target_provider_code, fallback_provider_code, preference_mode, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      merchantId,
      parsed.data.name,
      parsed.data.priorityOrder,
      parsed.data.isActive ? 1 : 0,
      JSON.stringify(parsed.data.paymentMethods),
      parsed.data.minAmountMinor,
      parsed.data.maxAmountMinor,
      parsed.data.targetProviderCode,
      parsed.data.fallbackProviderCode ?? null,
      parsed.data.preferenceMode,
      parsed.data.notes,
      now,
      now
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId,
      action: 'routing_rule.created',
      entityType: 'routing_rule',
      entityId: id,
      details: { name: parsed.data.name, target: parsed.data.targetProviderCode },
      ipAddress: req.ip || '',
    });

    res.status(201).json({ rules: loadMerchantRoutingRules(db, merchantId) });
  }
);

merchantRouter.patch(
  '/merchant/routing-rules/:id',
  requirePermission('routing:write'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const db = getDb();
    const existing = db
      .prepare('SELECT * FROM routing_rules WHERE id = ? AND merchant_id = ?')
      .get(req.params.id, merchantId) as Record<string, unknown> | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Routing rule not found.' });
      return;
    }

    const parsed = routingRuleSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid routing rule update.' });
      return;
    }

    const now = new Date().toISOString();
    const minAmt = parsed.data.minAmountMinor ?? Number(existing.min_amount_minor);
    const maxAmt = parsed.data.maxAmountMinor ?? Number(existing.max_amount_minor);
    if (maxAmt < minAmt) {
      res.status(400).json({ error: 'maxAmountMinor must be >= minAmountMinor.' });
      return;
    }

    db.prepare(
      `UPDATE routing_rules
       SET name = ?, priority_order = ?, is_active = ?, payment_methods_json = ?,
           min_amount_minor = ?, max_amount_minor = ?, target_provider_code = ?,
           fallback_provider_code = ?, preference_mode = ?, notes = ?, updated_at = ?
       WHERE id = ? AND merchant_id = ?`
    ).run(
      parsed.data.name ?? String(existing.name),
      parsed.data.priorityOrder ?? Number(existing.priority_order),
      parsed.data.isActive !== undefined ? (parsed.data.isActive ? 1 : 0) : Number(existing.is_active),
      parsed.data.paymentMethods
        ? JSON.stringify(parsed.data.paymentMethods)
        : String(existing.payment_methods_json),
      minAmt,
      maxAmt,
      parsed.data.targetProviderCode ?? String(existing.target_provider_code),
      parsed.data.fallbackProviderCode !== undefined
        ? parsed.data.fallbackProviderCode
        : (existing.fallback_provider_code as string | null),
      parsed.data.preferenceMode ?? String(existing.preference_mode),
      parsed.data.notes ?? String(existing.notes),
      now,
      req.params.id,
      merchantId
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId,
      action: 'routing_rule.updated',
      entityType: 'routing_rule',
      entityId: String(req.params.id),
      details: parsed.data,
      ipAddress: req.ip || '',
    });

    res.json({ rules: loadMerchantRoutingRules(db, merchantId) });
  }
);

merchantRouter.delete(
  '/merchant/routing-rules/:id',
  requirePermission('routing:write'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const db = getDb();
    const info = db
      .prepare('DELETE FROM routing_rules WHERE id = ? AND merchant_id = ?')
      .run(req.params.id, merchantId);

    if (info.changes === 0) {
      res.status(404).json({ error: 'Routing rule not found.' });
      return;
    }

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId,
      action: 'routing_rule.deleted',
      entityType: 'routing_rule',
      entityId: String(req.params.id),
      ipAddress: req.ip || '',
    });

    res.json({ rules: loadMerchantRoutingRules(db, merchantId) });
  }
);

merchantRouter.post(
  '/merchant/routing-rules/simulate',
  requirePermission('merchant:read'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const schema = z.object({
      paymentMethod: z.enum(['upi', 'card', 'netbanking', 'wallet']),
      amountMinor: z.number().int().min(100),
      currency: z.enum(['INR', 'USD', 'EUR', 'GBP']).default('INR'),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide paymentMethod, amountMinor >= 100, and currency.' });
      return;
    }

    const db = getDb();
    const trace = evaluateDeterministicRouting({
      configs: loadMerchantProviderConfigs(db, merchantId),
      rules: loadMerchantRoutingRules(db, merchantId),
      paymentMethod: parsed.data.paymentMethod as PaymentMethod,
      amountMinor: parsed.data.amountMinor,
      currency: parsed.data.currency,
    });

    res.json({ trace });
  }
);

// 5. Refunds
merchantRouter.get('/merchant/refunds', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.*, t.order_ref, t.amount_minor as txn_amount_minor
       FROM refunds r
       JOIN transactions t ON t.id = r.transaction_id
       WHERE r.merchant_id = ?
       ORDER BY r.created_at DESC`
    )
    .all(merchantId) as Array<Record<string, unknown>>;

  res.json({
    refunds: rows.map((r) => ({
      id: r.id,
      transactionId: r.transaction_id,
      merchantId: r.merchant_id,
      providerCode: r.provider_code,
      amountMinor: Number(r.amount_minor),
      txnAmountMinor: Number(r.txn_amount_minor),
      orderRef: r.order_ref,
      currency: r.currency,
      reason: r.reason,
      status: r.status,
      providerRefundId: r.provider_refund_id,
      createdAt: r.created_at,
    })),
  });
});

merchantRouter.post(
  '/merchant/refunds',
  requirePermission('refunds:write'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const schema = z.object({
      transactionId: z.string().trim().min(3),
      amountMinor: z.number().int().min(100),
      reason: z.string().trim().min(3).max(240),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide transactionId, amountMinor >= 100, and reason.' });
      return;
    }

    const db = getDb();
    const txn = db
      .prepare('SELECT * FROM transactions WHERE id = ? AND merchant_id = ?')
      .get(parsed.data.transactionId, merchantId) as Record<string, unknown> | undefined;

    if (!txn) {
      res.status(404).json({ error: 'Transaction not found for this merchant tenant.' });
      return;
    }

    if (!['captured', 'partially_refunded'].includes(String(txn.status))) {
      res.status(400).json({ error: 'Only captured or partially refunded transactions can be refunded.' });
      return;
    }

    const refundedSumRow = db
      .prepare(
        "SELECT COALESCE(SUM(amount_minor), 0) as total FROM refunds WHERE transaction_id = ? AND status = 'succeeded'"
      )
      .get(String(txn.id)) as { total: number };

    const remainingMinor = Number(txn.amount_minor) - refundedSumRow.total;
    if (parsed.data.amountMinor > remainingMinor) {
      res.status(400).json({
        error: `Refund amount exceeds remaining refundable balance (${remainingMinor} minor units).`,
      });
      return;
    }

    const adapter = getProviderAdapter(txn.provider_code as ProviderCode);
    const refundRes = adapter.refundSandboxPayment({
      transactionId: String(txn.id),
      providerTxnId: String(txn.provider_txn_id),
      amountMinor: parsed.data.amountMinor,
      currency: String(txn.currency),
      reason: parsed.data.reason,
    });

    const now = new Date().toISOString();
    const refundId = `ref_${crypto.randomBytes(7).toString('hex')}`;
    const refundStatus = refundRes.succeeded ? 'succeeded' : 'failed';

    db.prepare(
      `INSERT INTO refunds
        (id, transaction_id, merchant_id, provider_code, amount_minor, currency, reason, status, provider_refund_id, initiated_by_user_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      refundId,
      String(txn.id),
      merchantId,
      String(txn.provider_code),
      parsed.data.amountMinor,
      String(txn.currency),
      parsed.data.reason,
      refundStatus,
      refundRes.providerRefundId,
      req.user!.id,
      now,
      now
    );

    if (refundRes.succeeded) {
      const newRefundedTotal = refundedSumRow.total + parsed.data.amountMinor;
      const newTxnStatus =
        newRefundedTotal >= Number(txn.amount_minor) ? 'refunded' : 'partially_refunded';
      db.prepare('UPDATE transactions SET status = ?, updated_at = ? WHERE id = ?').run(
        newTxnStatus,
        now,
        String(txn.id)
      );
      db.prepare('UPDATE payment_intents SET status = ?, updated_at = ? WHERE id = ?').run(
        newTxnStatus,
        now,
        String(txn.payment_intent_id)
      );
    }

    const merchantRow = db
      .prepare('SELECT webhook_url, webhook_secret FROM merchants WHERE id = ?')
      .get(merchantId) as { webhook_url: string; webhook_secret: string };

    const whPayload = JSON.stringify({
      event: refundRes.succeeded ? 'refund.succeeded' : 'refund.failed',
      sandbox: true,
      refundId,
      transactionId: txn.id,
      amountMinor: parsed.data.amountMinor,
      currency: txn.currency,
      createdAt: now,
    });
    db.prepare(
      `INSERT INTO webhook_events
        (id, merchant_id, event_type, source, provider_code, target_url, payload_json, signature_header, delivery_status, http_status, attempt_count, created_at, delivered_at)
       VALUES (?, ?, ?, 'platform_outbound', ?, ?, ?, ?, 'delivered', 200, 1, ?, ?)`
    ).run(
      `wh_${crypto.randomBytes(7).toString('hex')}`,
      merchantId,
      refundRes.succeeded ? 'refund.succeeded' : 'refund.failed',
      String(txn.provider_code),
      merchantRow.webhook_url || 'https://merchant-sandbox.example/webhooks/quickpay',
      whPayload,
      signWebhookPayload(whPayload, merchantRow.webhook_secret),
      now,
      now
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId,
      action: `refund.${refundStatus}`,
      entityType: 'refund',
      entityId: refundId,
      details: { transactionId: txn.id, amountMinor: parsed.data.amountMinor },
      ipAddress: req.ip || '',
    });

    res.status(201).json({
      id: refundId,
      status: refundStatus,
      providerRefundId: refundRes.providerRefundId,
      errorMessage: refundRes.errorMessage,
    });
  }
);

// 6. Settlements & Reconciliation
merchantRouter.get('/merchant/settlements', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM settlements WHERE merchant_id = ? ORDER BY created_at DESC')
    .all(merchantId) as Array<Record<string, unknown>>;

  res.json({
    settlements: rows.map((s) => ({
      id: s.id,
      merchantId: s.merchant_id,
      providerCode: s.provider_code,
      settlementRef: s.settlement_ref,
      grossAmountMinor: Number(s.gross_amount_minor),
      feeMinor: Number(s.fee_minor),
      refundDeductionMinor: Number(s.refund_deduction_minor),
      netAmountMinor: Number(s.net_amount_minor),
      currency: s.currency,
      txnCount: Number(s.txn_count),
      status: s.status,
      settlementDate: s.settlement_date,
      utrRef: s.utr_ref,
      createdAt: s.created_at,
    })),
  });
});

merchantRouter.post(
  '/merchant/settlements/run',
  requirePermission('payments:write'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const db = getDb();
    const pendingRows = db
      .prepare(
        `SELECT r.id as rec_id, r.transaction_id, r.provider_code, t.amount_minor, t.fee_minor, t.net_amount_minor, t.currency
         FROM reconciliation_records r
         JOIN transactions t ON t.id = r.transaction_id
         WHERE r.merchant_id = ? AND r.match_status = 'pending' AND t.status = 'captured'`
      )
      .all(merchantId) as Array<{
      rec_id: string;
      transaction_id: string;
      provider_code: ProviderCode;
      amount_minor: number;
      fee_minor: number;
      net_amount_minor: number;
      currency: string;
    }>;

    if (pendingRows.length === 0) {
      res.json({ createdBatches: 0, message: 'No pending captured transactions to settle in sandbox.' });
      return;
    }

    const grouped = new Map<string, typeof pendingRows>();
    for (const row of pendingRows) {
      const list = grouped.get(row.provider_code) ?? [];
      list.push(row);
      grouped.set(row.provider_code, list);
    }

    const now = new Date().toISOString();
    let createdBatches = 0;

    db.exec('BEGIN;');
    try {
      for (const [provider, items] of grouped.entries()) {
        const gross = items.reduce((sum, i) => sum + i.amount_minor, 0);
        const fees = items.reduce((sum, i) => sum + i.fee_minor, 0);
        const net = items.reduce((sum, i) => sum + i.net_amount_minor, 0);
        const stlId = `stl_${crypto.randomBytes(6).toString('hex')}`;
        const ref = `STL-${provider.toUpperCase().slice(0, 3)}-${Date.now().toString().slice(-6)}`;
        const utr = `SBXUTR${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

        db.prepare(
          `INSERT INTO settlements
            (id, merchant_id, provider_code, settlement_ref, gross_amount_minor, fee_minor, refund_deduction_minor, net_amount_minor, currency, txn_count, status, settlement_date, utr_ref, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, 'settled', ?, ?, ?)`
        ).run(
          stlId,
          merchantId,
          provider,
          ref,
          gross,
          fees,
          net,
          items[0].currency,
          items.length,
          now.slice(0, 10),
          utr,
          now
        );

        for (const item of items) {
          db.prepare(
            `UPDATE reconciliation_records
             SET settlement_id = ?, settled_amount_minor = ?, variance_minor = 0, match_status = 'matched',
                 notes = 'Reconciled against sandbox settlement batch', reconciled_at = ?
             WHERE id = ?`
          ).run(stlId, item.net_amount_minor, now, item.rec_id);
        }
        createdBatches += 1;
      }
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
      action: 'settlement.batch_simulated',
      entityType: 'settlement',
      entityId: merchantId,
      details: { createdBatches, txnsSettled: pendingRows.length },
      ipAddress: req.ip || '',
    });

    res.status(201).json({
      createdBatches,
      txnsSettled: pendingRows.length,
      message: `Simulated ${createdBatches} sandbox settlement batch(es) across ${pendingRows.length} transactions.`,
    });
  }
);

merchantRouter.get('/merchant/reconciliation', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT r.*, t.order_ref, t.amount_minor as gross_amount_minor, s.settlement_ref
       FROM reconciliation_records r
       JOIN transactions t ON t.id = r.transaction_id
       LEFT JOIN settlements s ON s.id = r.settlement_id
       WHERE r.merchant_id = ?
       ORDER BY r.reconciled_at DESC`
    )
    .all(merchantId) as Array<Record<string, unknown>>;

  res.json({
    records: rows.map((r) => ({
      id: r.id,
      merchantId: r.merchant_id,
      transactionId: r.transaction_id,
      settlementId: r.settlement_id,
      settlementRef: r.settlement_ref ?? null,
      orderRef: r.order_ref,
      providerCode: r.provider_code,
      grossAmountMinor: Number(r.gross_amount_minor),
      expectedAmountMinor: Number(r.expected_amount_minor),
      settledAmountMinor: Number(r.settled_amount_minor),
      varianceMinor: Number(r.variance_minor),
      matchStatus: r.match_status,
      notes: r.notes,
      reconciledAt: r.reconciled_at,
    })),
  });
});

// 7. Reports Export
merchantRouter.get('/merchant/reports/export', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const format = req.query.format === 'json' ? 'json' : 'csv';
  const db = getDb();
  const txns = db
    .prepare('SELECT * FROM transactions WHERE merchant_id = ? ORDER BY created_at DESC')
    .all(merchantId) as Array<Record<string, unknown>>;

  if (format === 'json') {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', `attachment; filename="quickpay-sandbox-report-${merchantId}.json"`);
    res.send(JSON.stringify({ exportedAt: new Date().toISOString(), sandboxDemo: true, transactions: txns.map(mapTransactionRow) }, null, 2));
    return;
  }

  const headers = [
    'transaction_id',
    'order_ref',
    'customer_ref',
    'provider_code',
    'payment_method',
    'amount_minor',
    'fee_minor',
    'net_amount_minor',
    'currency',
    'status',
    'provider_txn_id',
    'created_at',
  ];

  const lines = [headers.join(',')];
  for (const t of txns) {
    lines.push(
      [
        csvSafeCell(t.id),
        csvSafeCell(t.order_ref),
        csvSafeCell(t.customer_ref),
        csvSafeCell(t.provider_code),
        csvSafeCell(t.payment_method),
        csvSafeCell(t.amount_minor),
        csvSafeCell(t.fee_minor),
        csvSafeCell(t.net_amount_minor),
        csvSafeCell(t.currency),
        csvSafeCell(t.status),
        csvSafeCell(t.provider_txn_id),
        csvSafeCell(t.created_at),
      ].join(',')
    );
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="quickpay-sandbox-report-${merchantId}.csv"`);
  res.send(lines.join('\n'));
});

// 8. Webhooks & Verification
merchantRouter.get('/merchant/webhooks', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const merchant = db
    .prepare('SELECT webhook_url, webhook_secret FROM merchants WHERE id = ?')
    .get(merchantId) as { webhook_url: string; webhook_secret: string } | undefined;

  const events = db
    .prepare('SELECT * FROM webhook_events WHERE merchant_id = ? ORDER BY created_at DESC LIMIT 100')
    .all(merchantId) as Array<Record<string, unknown>>;

  res.json({
    config: {
      webhookUrl: merchant?.webhook_url ?? '',
      signingSecretMasked: merchant?.webhook_secret
        ? `${merchant.webhook_secret.slice(0, 12)}••••••••`
        : '',
    },
    events: events.map((e) => ({
      id: e.id,
      merchantId: e.merchant_id,
      eventType: e.event_type,
      source: e.source,
      providerCode: e.provider_code,
      targetUrl: e.target_url,
      payloadJson: e.payload_json,
      signatureHeader: e.signature_header,
      deliveryStatus: e.delivery_status,
      httpStatus: Number(e.http_status),
      attemptCount: Number(e.attempt_count),
      createdAt: e.created_at,
    })),
  });
});

merchantRouter.patch(
  '/merchant/webhooks/config',
  requirePermission('developer:write'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const schema = z.object({
      webhookUrl: z.string().trim().max(300).optional(),
      rotateSecret: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid webhook configuration.' });
      return;
    }

    if (parsed.data.webhookUrl) {
      const check = validateWebhookTargetUrl(parsed.data.webhookUrl);
      if (!check.ok) {
        res.status(400).json({ error: check.error });
        return;
      }
    }

    const db = getDb();
    const current = db
      .prepare('SELECT webhook_url, webhook_secret FROM merchants WHERE id = ?')
      .get(merchantId) as { webhook_url: string; webhook_secret: string };

    const newUrl = parsed.data.webhookUrl !== undefined ? parsed.data.webhookUrl : current.webhook_url;
    const newSecret = parsed.data.rotateSecret
      ? `whsec_sbx_${generateSecretHex(16)}`
      : current.webhook_secret;

    db.prepare('UPDATE merchants SET webhook_url = ?, webhook_secret = ?, updated_at = ? WHERE id = ?').run(
      newUrl,
      newSecret,
      new Date().toISOString(),
      merchantId
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId,
      action: parsed.data.rotateSecret ? 'webhook.secret_rotated' : 'webhook.url_updated',
      entityType: 'merchant',
      entityId: merchantId,
      ipAddress: req.ip || '',
    });

    res.json({
      webhookUrl: newUrl,
      revealedSecret: parsed.data.rotateSecret ? newSecret : undefined,
      signingSecretMasked: `${newSecret.slice(0, 12)}••••••••`,
    });
  }
);

merchantRouter.post(
  '/merchant/webhooks/simulate-inbound',
  requirePermission('developer:write'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const schema = z.object({
      providerCode: z.string().trim().min(2).max(40),
      eventType: z.enum(['payment.captured', 'payment.failed', 'refund.succeeded', 'settlement.processed']),
      amountMinor: z.number().int().min(100).default(150000),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid inbound webhook simulation parameters.' });
      return;
    }

    const db = getDb();
    const merchant = db.prepare('SELECT webhook_secret FROM merchants WHERE id = ?').get(merchantId) as {
      webhook_secret: string;
    };
    const now = new Date().toISOString();
    const payloadStr = JSON.stringify({
      event: parsed.data.eventType,
      provider: parsed.data.providerCode,
      merchantId,
      amountMinor: parsed.data.amountMinor,
      sandbox: true,
      simulatedAt: now,
    });
    const sig = signWebhookPayload(payloadStr, merchant.webhook_secret);
    const verify = verifyWebhookSignature({
      payloadString: payloadStr,
      signatureHeader: sig,
      secret: merchant.webhook_secret,
    });

    const id = `wh_${crypto.randomBytes(7).toString('hex')}`;
    db.prepare(
      `INSERT INTO webhook_events
        (id, merchant_id, event_type, source, provider_code, target_url, payload_json, signature_header, delivery_status, http_status, attempt_count, created_at, delivered_at)
       VALUES (?, ?, ?, 'provider_inbound', ?, ?, ?, ?, ?, 200, 1, ?, ?)`
    ).run(
      id,
      merchantId,
      parsed.data.eventType,
      parsed.data.providerCode,
      `/api/webhooks/inbound/${parsed.data.providerCode}`,
      payloadStr,
      sig,
      verify.valid ? 'verified' : 'failed',
      now,
      now
    );

    res.status(201).json({ id, signatureHeader: sig, payloadJson: payloadStr, verification: verify });
  }
);

merchantRouter.post(
  '/merchant/webhooks/verify',
  requirePermission('merchant:read'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const schema = z.object({
      payloadString: z.string().min(2),
      signatureHeader: z.string().min(5),
      customSecret: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide payloadString and signatureHeader.' });
      return;
    }

    const db = getDb();
    const merchant = db.prepare('SELECT webhook_secret FROM merchants WHERE id = ?').get(merchantId) as {
      webhook_secret: string;
    };

    const result = verifyWebhookSignature({
      payloadString: parsed.data.payloadString,
      signatureHeader: parsed.data.signatureHeader,
      secret: parsed.data.customSecret?.trim() || merchant.webhook_secret,
    });

    res.json(result);
  }
);

// 9. API Keys
merchantRouter.get('/merchant/api-keys', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, merchant_id, name, key_prefix, environment, scopes_json, status, last_used_at, created_at
       FROM api_keys WHERE merchant_id = ? ORDER BY created_at DESC`
    )
    .all(merchantId) as Array<Record<string, unknown>>;

  res.json({
    apiKeys: rows.map((k) => ({
      id: k.id,
      merchantId: k.merchant_id,
      name: k.name,
      keyPrefix: k.key_prefix,
      environment: k.environment,
      scopes: JSON.parse(String(k.scopes_json)),
      status: k.status,
      lastUsedAt: k.last_used_at,
      createdAt: k.created_at,
    })),
  });
});

merchantRouter.post(
  '/merchant/api-keys',
  requirePermission('developer:write'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const schema = z.object({
      name: z.string().trim().min(2).max(80),
      scopes: z.array(z.string()).min(1).default(['payments:write', 'refunds:write']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide an API key name and at least one scope.' });
      return;
    }

    const db = getDb();
    const { rawKey, prefix, keyHash } = generateSandboxApiKey();
    const id = `key_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO api_keys (id, merchant_id, name, key_prefix, key_hash, environment, scopes_json, status, created_by_user_id, created_at)
       VALUES (?, ?, ?, ?, ?, 'sandbox', ?, 'active', ?, ?)`
    ).run(id, merchantId, parsed.data.name, prefix, keyHash, JSON.stringify(parsed.data.scopes), req.user!.id, now);

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId,
      action: 'api_key.created',
      entityType: 'api_key',
      entityId: id,
      details: { name: parsed.data.name, prefix },
      ipAddress: req.ip || '',
    });

    res.status(201).json({
      id,
      name: parsed.data.name,
      keyPrefix: prefix,
      rawKey,
      createdAt: now,
    });
  }
);

merchantRouter.delete(
  '/merchant/api-keys/:id',
  requirePermission('developer:write'),
  (req: AuthenticatedRequest, res) => {
    const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
    if (!merchantId) return;

    const db = getDb();
    const info = db
      .prepare("UPDATE api_keys SET status = 'revoked' WHERE id = ? AND merchant_id = ?")
      .run(req.params.id, merchantId);

    if (info.changes === 0) {
      res.status(404).json({ error: 'API key not found.' });
      return;
    }

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId,
      action: 'api_key.revoked',
      entityType: 'api_key',
      entityId: String(req.params.id),
      ipAddress: req.ip || '',
    });

    res.json({ ok: true });
  }
);

// 10. Team & Permissions
merchantRouter.get('/merchant/team', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const rows = db
    .prepare(
      `SELECT u.id, u.email, u.full_name, u.status as user_status, mu.role_code, mu.status as membership_status, mu.created_at
       FROM merchant_users mu
       JOIN users u ON u.id = mu.user_id
       WHERE mu.merchant_id = ?
       ORDER BY mu.created_at ASC`
    )
    .all(merchantId) as Array<Record<string, unknown>>;

  res.json({
    members: rows.map((r) => ({
      userId: r.id,
      email: r.email,
      fullName: r.full_name,
      roleCode: r.role_code,
      status: r.membership_status,
      userStatus: r.user_status,
      createdAt: r.created_at,
    })),
  });
});

merchantRouter.post('/merchant/team', requirePermission('team:write'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const schema = z.object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    roleCode: z.enum([
      'merchant_owner',
      'merchant_admin',
      'finance_manager',
      'ops_user',
      'developer',
      'merchant_analyst',
    ]),
    temporaryPassword: z.string().min(8).max(128),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide valid name, email, merchant role, and 8+ character password.' });
    return;
  }

  const db = getDb();
  const email = parsed.data.email.toLowerCase();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'A user with this email already exists.' });
    return;
  }

  const now = new Date().toISOString();
  const userId = `usr_${crypto.randomBytes(7).toString('hex')}`;
  db.exec('BEGIN;');
  try {
    db.prepare(
      `INSERT INTO users (id, email, full_name, password_hash, status, is_platform_admin, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'active', 0, ?, ?)`
    ).run(userId, email, parsed.data.fullName, hashPassword(parsed.data.temporaryPassword), now, now);

    db.prepare(
      `INSERT INTO merchant_users (id, merchant_id, user_id, role_code, status, created_at)
       VALUES (?, ?, ?, ?, 'active', ?)`
    ).run(`mu_${crypto.randomBytes(6).toString('hex')}`, merchantId, userId, parsed.data.roleCode, now);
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
    action: 'team.member_added',
    entityType: 'user',
    entityId: userId,
    details: { email, roleCode: parsed.data.roleCode },
    ipAddress: req.ip || '',
  });

  res.status(201).json({ userId, email, roleCode: parsed.data.roleCode });
});

// 11. Business Profile & Support & Sample Seed
merchantRouter.get('/merchant/profile', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT m.*, o.name as organisation_name, o.legal_name, o.country
       FROM merchants m
       JOIN organisations o ON o.id = m.organisation_id
       WHERE m.id = ?`
    )
    .get(merchantId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Merchant profile not found.' });
    return;
  }

  res.json({
    profile: {
      id: row.id,
      organisationId: row.organisation_id,
      organisationName: row.organisation_name,
      legalName: row.legal_name,
      country: row.country,
      name: row.name,
      merchantCode: row.merchant_code,
      businessType: row.business_type,
      websiteUrl: row.website_url,
      settlementCurrency: row.settlement_currency,
      onboardingStatus: row.onboarding_status,
      sandboxEnabled: Number(row.sandbox_enabled) === 1,
      supportEmail: row.support_email,
      webhookUrl: row.webhook_url,
      createdAt: row.created_at,
    },
  });
});

merchantRouter.patch('/merchant/profile', requirePermission('profile:write'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const schema = z.object({
    name: z.string().trim().min(2).max(120).optional(),
    businessType: z.string().trim().min(2).max(120).optional(),
    websiteUrl: z.string().trim().max(240).optional(),
    supportEmail: z.string().trim().email().optional(),
    settlementCurrency: z.enum(['INR', 'USD', 'EUR', 'GBP']).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update fields.' });
    return;
  }

  const db = getDb();
  const current = db.prepare('SELECT * FROM merchants WHERE id = ?').get(merchantId) as Record<string, unknown>;
  const now = new Date().toISOString();

  db.prepare(
    `UPDATE merchants
     SET name = ?, business_type = ?, website_url = ?, support_email = ?, settlement_currency = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    parsed.data.name ?? String(current.name),
    parsed.data.businessType ?? String(current.business_type),
    parsed.data.websiteUrl ?? String(current.website_url),
    parsed.data.supportEmail ?? String(current.support_email),
    parsed.data.settlementCurrency ?? String(current.settlement_currency),
    now,
    merchantId
  );

  writeAuditLog({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleCode,
    merchantId,
    action: 'merchant.profile_updated',
    entityType: 'merchant',
    entityId: merchantId,
    details: parsed.data,
    ipAddress: req.ip || '',
  });

  res.json({ ok: true });
});

merchantRouter.get('/merchant/support', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM support_tickets WHERE merchant_id = ? ORDER BY created_at DESC')
    .all(merchantId) as Array<Record<string, unknown>>;

  res.json({
    tickets: rows.map((t) => ({
      id: t.id,
      merchantId: t.merchant_id,
      subject: t.subject,
      category: t.category,
      priority: t.priority,
      description: t.description,
      status: t.status,
      createdAt: t.created_at,
    })),
  });
});

merchantRouter.post('/merchant/support', requirePermission('merchant:read'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const schema = z.object({
    subject: z.string().trim().min(4).max(160),
    category: z.enum(['Integration & API', 'Routing & Providers', 'Settlements & Recon', 'Account & Access']),
    priority: z.enum(['low', 'medium', 'high']).default('medium'),
    description: z.string().trim().min(10).max(2000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide a valid subject and description (min 10 chars).' });
    return;
  }

  const db = getDb();
  const id = `tkt_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO support_tickets (id, merchant_id, created_by_user_id, subject, category, priority, description, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?)`
  ).run(id, merchantId, req.user!.id, parsed.data.subject, parsed.data.category, parsed.data.priority, parsed.data.description, now);

  res.status(201).json({ id, status: 'open', createdAt: now });
});

merchantRouter.post('/merchant/demo-seed', requirePermission('payments:write'), (req: AuthenticatedRequest, res) => {
  const merchantId = resolveScopedMerchantId(req, res, getQueryMerchantId(req));
  if (!merchantId) return;

  const db = getDb();
  const merchant = db.prepare('SELECT name FROM merchants WHERE id = ?').get(merchantId) as { name: string };
  seedMerchantSampleTransactions(db, merchantId, req.user!.id, merchant.name);
  res.json({ ok: true, message: 'Sample sandbox data ensured for merchant workspace.' });
});
