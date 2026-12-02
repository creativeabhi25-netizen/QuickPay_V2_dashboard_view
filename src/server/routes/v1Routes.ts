import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.ts';

export const v1Router = Router();

const DEFAULT_MERCHANT_ID = 'qp_merch_verve_d2c';

const topupSchema = z.object({
  amountInr: z.number().min(100).max(5000000),
});

interface MerchantRow {
  id: string;
  name: string;
  business_name: string;
  support_email: string;
  website_url: string;
  gstin: string;
  settlement_cycle: string;
  test_balance_paise: number;
  default_provider: string;
  created_at: string;
  updated_at: string;
}

interface TransactionRow {
  id: string;
  merchant_id: string;
  txnid: string;
  mihpayid: string | null;
  amount_paise: number;
  currency: string;
  method: string;
  status: string;
  provider: string;
  product_info: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  failure_reason: string | null;
  raw_request_json: string;
  raw_response_json: string;
  timeline_json: string;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

function getActiveMerchant(): MerchantRow | undefined {
  const db = getDb();
  return db
    .prepare('SELECT * FROM qp_merchants WHERE id = ? LIMIT 1')
    .get(DEFAULT_MERCHANT_ID) as MerchantRow | undefined;
}

// GET /api/v1/merchant
v1Router.get('/v1/merchant', (_req, res) => {
  const merchant = getActiveMerchant();
  if (!merchant) {
    return res.status(404).json({ error: 'Merchant record not found. Run db:seed.' });
  }
  return res.json({
    merchant: {
      id: merchant.id,
      name: merchant.name,
      businessName: merchant.business_name,
      supportEmail: merchant.support_email,
      websiteUrl: merchant.website_url,
      gstin: merchant.gstin,
      settlementCycle: merchant.settlement_cycle,
      testBalancePaise: merchant.test_balance_paise,
      defaultProvider: merchant.default_provider,
      mode: 'test',
      liveModeDisabledReason: 'Disabled in this build',
      payuConfigured: Boolean(process.env.PAYU_KEY && process.env.PAYU_SALT),
    },
  });
});

// POST /api/v1/balance/topup
v1Router.post('/v1/balance/topup', (req, res) => {
  const parsed = topupSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'Enter a valid test balance amount between ₹100 and ₹50,00,000.',
    });
  }
  const merchant = getActiveMerchant();
  if (!merchant) {
    return res.status(404).json({ error: 'Merchant not found.' });
  }
  const addPaise = Math.round(parsed.data.amountInr * 100);
  const nowIso = new Date().toISOString();
  const db = getDb();

  db.prepare(
    'UPDATE qp_merchants SET test_balance_paise = test_balance_paise + ?, updated_at = ? WHERE id = ?'
  ).run(addPaise, nowIso, merchant.id);

  const updated = getActiveMerchant()!;
  return res.json({
    testBalancePaise: updated.test_balance_paise,
    addedPaise: addPaise,
  });
});

// GET /api/v1/overview?range=7d|30d
v1Router.get('/v1/overview', (req, res) => {
  const rangeParam = String(req.query.range ?? '30d');
  const days = rangeParam === '7d' ? 7 : 30;
  const db = getDb();

  const txns = db
    .prepare(
      `SELECT id, txnid, mihpayid, amount_paise, currency, method, status, provider,
              product_info, customer_name, customer_email, created_at
       FROM qp_transactions
       WHERE merchant_id = ?
       ORDER BY created_at DESC`
    )
    .all(DEFAULT_MERCHANT_ID) as Array<{
    id: string;
    txnid: string;
    mihpayid: string | null;
    amount_paise: number;
    currency: string;
    method: string;
    status: string;
    provider: string;
    product_info: string;
    customer_name: string;
    customer_email: string;
    created_at: string;
  }>;

  const anchorTime =
    txns.length > 0 ? new Date(txns[0].created_at).getTime() : Date.now();
  const cutoffTime = anchorTime - days * 86400000;

  const scoped = txns.filter((t) => new Date(t.created_at).getTime() >= cutoffTime);
  const successfulStatuses = new Set(['success', 'refunded', 'partially_refunded']);

  let totalVolumePaise = 0;
  let netRevenuePaise = 0;
  let successCount = 0;
  let terminalCount = 0;

  const methodTotals: Record<string, { method: string; count: number; volumePaise: number }> = {
    upi: { method: 'UPI', count: 0, volumePaise: 0 },
    card: { method: 'Card', count: 0, volumePaise: 0 },
    netbanking: { method: 'Netbanking', count: 0, volumePaise: 0 },
    wallet: { method: 'Wallet', count: 0, volumePaise: 0 },
  };

  const dailyBuckets = new Map<
    string,
    { date: string; volumeInr: number; successCount: number; failedCount: number }
  >();

  for (let d = days - 1; d >= 0; d--) {
    const dt = new Date(anchorTime - d * 86400000).toISOString().slice(0, 10);
    dailyBuckets.set(dt, { date: dt, volumeInr: 0, successCount: 0, failedCount: 0 });
  }

  for (const t of scoped) {
    const isSuccess = successfulStatuses.has(t.status);
    if (isSuccess || t.status === 'failed') {
      terminalCount += 1;
    }
    if (isSuccess) {
      successCount += 1;
      totalVolumePaise += t.amount_paise;
      // Indicative 0.08% (8 bps) orchestration margin on successful volume
      netRevenuePaise += Math.round(t.amount_paise * 0.0008);
    }

    const methodEntry = methodTotals[t.method];
    if (methodEntry && isSuccess) {
      methodEntry.count += 1;
      methodEntry.volumePaise += t.amount_paise;
    }

    const dayKey = t.created_at.slice(0, 10);
    const bucket = dailyBuckets.get(dayKey);
    if (bucket) {
      if (isSuccess) {
        bucket.volumeInr += Math.round(t.amount_paise / 100);
        bucket.successCount += 1;
      } else if (t.status === 'failed') {
        bucket.failedCount += 1;
      }
    }
  }

  const pendingSettlementRow = db
    .prepare(
      `SELECT COALESCE(SUM(expected_paise), 0) as total_pending
       FROM qp_settlements
       WHERE merchant_id = ? AND status IN ('pending', 'processing')`
    )
    .get(DEFAULT_MERCHANT_ID) as { total_pending: number };

  const providerConfigs = db
    .prepare(
      `SELECT provider_code, display_name, status, is_enabled, simulated_outage,
              priority, fee_bps, avg_latency_ms, success_rate, notes
       FROM qp_provider_configs
       WHERE merchant_id = ?
       ORDER BY priority ASC`
    )
    .all(DEFAULT_MERCHANT_ID) as Array<{
    provider_code: string;
    display_name: string;
    status: string;
    is_enabled: number;
    simulated_outage: number;
    priority: number;
    fee_bps: number;
    avg_latency_ms: number;
    success_rate: number;
    notes: string;
  }>;

  const successRate =
    terminalCount > 0 ? Number(((successCount / terminalCount) * 100).toFixed(1)) : 0;

  return res.json({
    range: `${days}d`,
    kpis: {
      totalVolumePaise,
      successRate,
      transactionCount: scoped.length,
      netRevenuePaise,
      pendingSettlementPaise: pendingSettlementRow?.total_pending ?? 0,
    },
    volumeSeries: Array.from(dailyBuckets.values()),
    methodMix: Object.values(methodTotals).map((m) => ({
      ...m,
      sharePct:
        totalVolumePaise > 0
          ? Number(((m.volumePaise / totalVolumePaise) * 100).toFixed(1))
          : 0,
    })),
    providers: providerConfigs.map((p) => ({
      code: p.provider_code,
      displayName: p.display_name,
      status: p.status,
      isEnabled: p.is_enabled === 1,
      simulatedOutage: p.simulated_outage === 1,
      priority: p.priority,
      feeBps: p.fee_bps,
      avgLatencyMs: p.avg_latency_ms,
      successRate: p.success_rate,
      notes: p.notes,
      credentialsConfigured:
        p.provider_code === 'payu_sandbox'
          ? Boolean(process.env.PAYU_KEY && process.env.PAYU_SALT)
          : p.provider_code === 'mock_provider',
    })),
    recentTransactions: txns.slice(0, 8).map((t) => ({
      id: t.id,
      txnid: t.txnid,
      mihpayid: t.mihpayid,
      amountPaise: t.amount_paise,
      currency: t.currency,
      method: t.method,
      status: t.status,
      provider: t.provider,
      productInfo: t.product_info,
      customerName: t.customer_name,
      customerEmail: t.customer_email,
      createdAt: t.created_at,
    })),
  });
});

// GET /api/v1/payments
v1Router.get('/v1/payments', (req, res) => {
  const db = getDb();
  const status = String(req.query.status ?? '').trim();
  const method = String(req.query.method ?? '').trim();
  const provider = String(req.query.provider ?? '').trim();
  const q = String(req.query.q ?? '').trim();
  const from = String(req.query.from ?? '').trim();
  const to = String(req.query.to ?? '').trim();
  const minAmountInr = Number(req.query.minAmount ?? '');
  const maxAmountInr = Number(req.query.maxAmount ?? '');
  const page = Math.max(1, Number(req.query.page ?? 1) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize ?? 20) || 20));

  const where: string[] = ['merchant_id = ?'];
  const params: Array<string | number> = [DEFAULT_MERCHANT_ID];

  if (status && status !== 'all') {
    where.push('status = ?');
    params.push(status);
  }
  if (method && method !== 'all') {
    where.push('method = ?');
    params.push(method);
  }
  if (provider && provider !== 'all') {
    where.push('provider = ?');
    params.push(provider);
  }
  if (from) {
    where.push('created_at >= ?');
    params.push(`${from}T00:00:00.000Z`);
  }
  if (to) {
    where.push('created_at <= ?');
    params.push(`${to}T23:59:59.999Z`);
  }
  if (Number.isFinite(minAmountInr) && String(req.query.minAmount ?? '') !== '') {
    where.push('amount_paise >= ?');
    params.push(Math.round(minAmountInr * 100));
  }
  if (Number.isFinite(maxAmountInr) && String(req.query.maxAmount ?? '') !== '') {
    where.push('amount_paise <= ?');
    params.push(Math.round(maxAmountInr * 100));
  }
  if (q) {
    const like = `%${q}%`;
    where.push(
      '(txnid LIKE ? OR COALESCE(mihpayid, \'\') LIKE ? OR customer_name LIKE ? OR customer_email LIKE ?)'
    );
    params.push(like, like, like, like);
  }

  const whereSql = where.join(' AND ');
  const countRow = db
    .prepare(`SELECT COUNT(*) as total FROM qp_transactions WHERE ${whereSql}`)
    .get(...params) as { total: number };

  const offset = (page - 1) * pageSize;
  const rows = db
    .prepare(
      `SELECT id, txnid, mihpayid, amount_paise, currency, method, status, provider,
              product_info, customer_name, customer_email, customer_phone, failure_reason,
              verified_at, created_at, updated_at
       FROM qp_transactions
       WHERE ${whereSql}
       ORDER BY created_at DESC
       LIMIT ? OFFSET ?`
    )
    .all(...params, pageSize, offset) as Array<Omit<TransactionRow, 'merchant_id' | 'raw_request_json' | 'raw_response_json' | 'timeline_json'>>;

  return res.json({
    total: countRow.total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(countRow.total / pageSize)),
    payments: rows.map((r) => ({
      id: r.id,
      txnid: r.txnid,
      mihpayid: r.mihpayid,
      amountPaise: r.amount_paise,
      currency: r.currency,
      method: r.method,
      status: r.status,
      provider: r.provider,
      productInfo: r.product_info,
      customerName: r.customer_name,
      customerEmail: r.customer_email,
      customerPhone: r.customer_phone,
      failureReason: r.failure_reason,
      verifiedAt: r.verified_at,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
  });
});

// GET /api/v1/payments/:txnid
v1Router.get('/v1/payments/:txnid', (req, res) => {
  const db = getDb();
  const txnid = String(req.params.txnid ?? '').trim();
  const row = db
    .prepare('SELECT * FROM qp_transactions WHERE txnid = ? AND merchant_id = ? LIMIT 1')
    .get(txnid, DEFAULT_MERCHANT_ID) as TransactionRow | undefined;

  if (!row) {
    return res.status(404).json({ error: 'Transaction not found.' });
  }

  const refunds = db
    .prepare(
      `SELECT id, refund_token, mihpayid, amount_paise, status, reason, created_at
       FROM qp_refunds
       WHERE transaction_id = ?
       ORDER BY created_at DESC`
    )
    .all(row.id) as Array<{
    id: string;
    refund_token: string;
    mihpayid: string | null;
    amount_paise: number;
    status: string;
    reason: string;
    created_at: string;
  }>;

  let rawRequest: unknown = {};
  let rawResponse: unknown = {};
  let timeline: unknown[] = [];
  try {
    rawRequest = JSON.parse(row.raw_request_json);
  } catch {
    rawRequest = {};
  }
  try {
    rawResponse = JSON.parse(row.raw_response_json);
  } catch {
    rawResponse = {};
  }
  try {
    timeline = JSON.parse(row.timeline_json);
  } catch {
    timeline = [];
  }

  return res.json({
    payment: {
      id: row.id,
      txnid: row.txnid,
      mihpayid: row.mihpayid,
      amountPaise: row.amount_paise,
      currency: row.currency,
      method: row.method,
      status: row.status,
      provider: row.provider,
      productInfo: row.product_info,
      customerName: row.customer_name,
      customerEmail: row.customer_email,
      customerPhone: row.customer_phone,
      failureReason: row.failure_reason,
      rawRequest,
      rawResponse,
      timeline,
      verifiedAt: row.verified_at,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    refunds: refunds.map((rf) => ({
      id: rf.id,
      refundToken: rf.refund_token,
      mihpayid: rf.mihpayid,
      amountPaise: rf.amount_paise,
      status: rf.status,
      reason: rf.reason,
      createdAt: rf.created_at,
    })),
  });
});
