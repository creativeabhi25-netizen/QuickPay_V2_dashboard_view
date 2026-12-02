import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.ts';
import {
  type AuthenticatedRequest,
  requireAnyPermission,
  requireAuth,
  requirePermission,
  requirePlatformAdmin,
} from '../auth/middleware.ts';
import { writeAuditLog } from '../services/auditService.ts';
import { csvSafeCell } from '../services/csvService.ts';

export const opsRouter = Router();

function computeDateWindow(preset: string, customFrom?: string, customTo?: string): { startIso: string; endIso: string } {
  const now = new Date();
  const startOfDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0)).toISOString();
  const endOfNow = now.toISOString();

  switch (preset) {
    case 'today':
      return { startIso: startOfDay(now), endIso: endOfNow };
    case 'yesterday': {
      const y = new Date(now.getTime() - 86400_000);
      const yEnd = new Date(Date.UTC(y.getUTCFullYear(), y.getUTCMonth(), y.getUTCDate(), 23, 59, 59)).toISOString();
      return { startIso: startOfDay(y), endIso: yEnd };
    }
    case '7d':
      return { startIso: new Date(now.getTime() - 7 * 86400_000).toISOString(), endIso: endOfNow };
    case 'this_month':
      return { startIso: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString(), endIso: endOfNow };
    case 'prev_month': {
      const s = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      const e = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0, 23, 59, 59));
      return { startIso: s.toISOString(), endIso: e.toISOString() };
    }
    case 'custom':
      if (customFrom && customTo) {
        return { startIso: `${customFrom}T00:00:00.000Z`, endIso: `${customTo}T23:59:59.999Z` };
      }
      return { startIso: new Date(now.getTime() - 30 * 86400_000).toISOString(), endIso: endOfNow };
    case '30d':
    default:
      return { startIso: new Date(now.getTime() - 30 * 86400_000).toISOString(), endIso: endOfNow };
  }
}

// 1. Executive Business Dashboard (All 19 KPIs + Charts)
opsRouter.get(
  '/admin/executive-dashboard',
  requireAuth,
  requirePlatformAdmin,
  (req, res) => {
    const db = getDb();
    const preset = typeof req.query.range === 'string' ? req.query.range : '30d';
    const customFrom = typeof req.query.from === 'string' ? req.query.from : undefined;
    const customTo = typeof req.query.to === 'string' ? req.query.to : undefined;
    const { startIso, endIso } = computeDateWindow(preset, customFrom, customTo);

    const merchantsRow = db
      .prepare(
        `SELECT
           COUNT(*) as total_onboarded,
           SUM(CASE WHEN onboarding_status = 'pending_review' THEN 1 ELSE 0 END) as in_onboarding,
           SUM(CASE WHEN onboarding_status = 'sandbox_active' THEN 1 ELSE 0 END) as active_merchants,
           SUM(CASE WHEN onboarding_status = 'suspended' THEN 1 ELSE 0 END) as suspended_merchants
         FROM merchants`
      )
      .get() as Record<string, number>;

    const prospectsRow = db
      .prepare(
        `SELECT COUNT(*) as total_prospects,
                COALESCE(SUM(expected_monthly_gmv_minor), 0) as prospect_pipeline_gmv_minor
         FROM merchant_leads
         WHERE stage NOT IN ('Active', 'Lost')`
      )
      .get() as Record<string, number>;

    const rangeTxns = db
      .prepare(
        `SELECT t.*, m.name as merchant_name
         FROM transactions t
         JOIN merchants m ON m.id = t.merchant_id
         WHERE t.created_at >= ? AND t.created_at <= ?
         ORDER BY t.created_at ASC`
      )
      .all(startIso, endIso) as Array<Record<string, unknown>>;

    let totalGmvMinor = 0;
    let successfulVolumeMinor = 0;
    let failedVolumeMinor = 0;
    let successCount = 0;

    const todayStr = new Date().toISOString().slice(0, 10);
    const monthStr = new Date().toISOString().slice(0, 7);
    let dailyGmvMinor = 0;
    let monthlyGmvMinor = 0;

    const trendMap: Record<string, { date: string; gmvMinor: number; txns: number; succeeded: number }> = {};
    const byProvider: Record<string, { providerCode: string; volumeMinor: number; count: number; succeeded: number }> = {};
    const byMerchant: Record<string, { merchantId: string; merchantName: string; volumeMinor: number; count: number }> = {};

    for (const t of rangeTxns) {
      const amt = Number(t.amount_minor);
      const status = String(t.status);
      const day = String(t.created_at).slice(0, 10);
      const month = String(t.created_at).slice(0, 7);
      const prov = String(t.provider_code);
      const mId = String(t.merchant_id);
      const mName = String(t.merchant_name);

      totalGmvMinor += amt;
      if (status !== 'failed') {
        successfulVolumeMinor += amt;
        successCount += 1;
        if (day === todayStr) dailyGmvMinor += amt;
        if (month === monthStr) monthlyGmvMinor += amt;
      } else {
        failedVolumeMinor += amt;
      }

      if (!trendMap[day]) trendMap[day] = { date: day, gmvMinor: 0, txns: 0, succeeded: 0 };
      trendMap[day].txns += 1;
      if (status !== 'failed') {
        trendMap[day].gmvMinor += amt;
        trendMap[day].succeeded += 1;
      }

      if (!byProvider[prov]) byProvider[prov] = { providerCode: prov, volumeMinor: 0, count: 0, succeeded: 0 };
      byProvider[prov].count += 1;
      if (status !== 'failed') {
        byProvider[prov].volumeMinor += amt;
        byProvider[prov].succeeded += 1;
      }

      if (!byMerchant[mId]) byMerchant[mId] = { merchantId: mId, merchantName: mName, volumeMinor: 0, count: 0 };
      byMerchant[mId].count += 1;
      if (status !== 'failed') byMerchant[mId].volumeMinor += amt;
    }

    const refundMinor = (
      db.prepare("SELECT COALESCE(SUM(amount_minor), 0) as v FROM refunds WHERE status = 'succeeded'").get() as { v: number }
    ).v;
    const disputeMinor = (
      db.prepare("SELECT COALESCE(SUM(amount_minor), 0) as v FROM disputes WHERE stage NOT IN ('won','reversed','closed')").get() as { v: number }
    ).v;
    const settlementRow = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status != 'settled' THEN net_amount_minor ELSE 0 END), 0) as pending_minor,
           COALESCE(SUM(CASE WHEN status = 'settled' THEN net_amount_minor ELSE 0 END), 0) as settled_minor
         FROM settlements`
      )
      .get() as { pending_minor: number; settled_minor: number };
    const revRow = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN commission_status = 'earned' THEN quickpay_revenue_minor ELSE 0 END), 0) as earned_minor,
           COALESCE(SUM(CASE WHEN commission_status IN ('expected','pending') THEN quickpay_revenue_minor ELSE 0 END), 0) as expected_minor
         FROM revenue_ledger`
      )
      .get() as { earned_minor: number; expected_minor: number };

    // ₹100 Crore planning target = 1,000,000,000 INR = 100,000,000,000 minor units (clearly marked as Planning Target!)
    const monthlyPlanningTargetMinor = 100_000_000_000;

    res.json({
      isSandboxDemo: true,
      dateRange: { preset, startIso, endIso },
      kpis: {
        totalOnboardedMerchants: merchantsRow.total_onboarded,
        prospectiveMerchants: prospectsRow.total_prospects,
        prospectPipelineGmvMinor: prospectsRow.prospect_pipeline_gmv_minor,
        merchantsInOnboarding: merchantsRow.in_onboarding,
        activeMerchants: merchantsRow.active_merchants,
        suspendedMerchants: merchantsRow.suspended_merchants,
        totalGmvMinor,
        monthlyGmvMinor,
        dailyGmvMinor,
        successfulVolumeMinor,
        successRatePct: rangeTxns.length > 0 ? Number(((successCount / rangeTxns.length) * 100).toFixed(1)) : 0,
        failedVolumeMinor,
        refundVolumeMinor: refundMinor,
        disputeVolumeMinor: disputeMinor,
        settlementPendingMinor: settlementRow.pending_minor,
        settledVolumeMinor: settlementRow.settled_minor,
        revenueEarnedMinor: revRow.earned_minor,
        expectedCommissionsMinor: revRow.expected_minor,
        monthlyPlanningTargetMinor,
        targetAchievementPct: Number(((monthlyGmvMinor / monthlyPlanningTargetMinor) * 100).toFixed(6)),
      },
      trends: Object.values(trendMap).map((d) => ({
        ...d,
        successRatePct: d.txns > 0 ? Number(((d.succeeded / d.txns) * 100).toFixed(1)) : 0,
      })),
      providerDistribution: Object.values(byProvider).map((p) => ({
        ...p,
        successRatePct: p.count > 0 ? Number(((p.succeeded / p.count) * 100).toFixed(1)) : 0,
      })),
      merchantDistribution: Object.values(byMerchant),
    });
  }
);

// 2. Real-Time Operations Command Center & Failure Analytics
opsRouter.get(
  '/admin/ops/command-center',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('ops:read'),
  (_req, res) => {
    const db = getDb();
    const todayPrefix = new Date().toISOString().slice(0, 10);

    const todayStats = db
      .prepare(
        `SELECT COUNT(*) as total,
                SUM(CASE WHEN status IN ('captured','refunded','partially_refunded') THEN 1 ELSE 0 END) as succeeded,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed,
                SUM(CASE WHEN status = 'authorized' THEN 1 ELSE 0 END) as pending
         FROM transactions WHERE created_at >= ?`
      )
      .get(`${todayPrefix}T00:00:00`) as Record<string, number>;

    const avgLatency = (
      db.prepare('SELECT COALESCE(AVG(latency_ms), 0) as avg_ms FROM payment_attempts').get() as { avg_ms: number }
    ).avg_ms;
    const failedWebhooks = (
      db.prepare("SELECT COUNT(*) as cnt FROM webhook_events WHERE delivery_status = 'failed'").get() as { cnt: number }
    ).cnt;
    const failedRefunds = (
      db.prepare("SELECT COUNT(*) as cnt FROM refunds WHERE status = 'failed'").get() as { cnt: number }
    ).cnt;
    const openExceptions = (
      db.prepare("SELECT COUNT(*) as cnt FROM reconciliation_exceptions WHERE investigation_status != 'resolved'").get() as {
        cnt: number;
      }
    ).cnt;
    const downProviders = (
      db.prepare("SELECT COUNT(*) as cnt FROM provider_configurations WHERE health_status = 'down' AND is_enabled = 1").get() as {
        cnt: number;
      }
    ).cnt;

    const failureBreakdown = db
      .prepare(
        `SELECT COALESCE(failure_category, 'Unknown or unmapped error') as category,
                COUNT(*) as count,
                COALESCE(SUM(amount_minor), 0) as volume_minor
         FROM transactions WHERE status = 'failed'
         GROUP BY category
         ORDER BY count DESC`
      )
      .all();

    const alertRules = db.prepare('SELECT * FROM ops_alert_rules ORDER BY priority DESC').all() as Array<
      Record<string, unknown>
    >;
    const alerts = db.prepare('SELECT * FROM ops_alerts ORDER BY triggered_at DESC LIMIT 100').all() as Array<
      Record<string, unknown>
    >;

    const totalToday = todayStats.total || 0;
    const succToday = todayStats.succeeded || 0;

    res.json({
      isSandboxDemo: true,
      today: {
        totalTxns: totalToday,
        succeededTxns: succToday,
        failedTxns: todayStats.failed || 0,
        pendingTxns: todayStats.pending || 0,
        successRatePct: totalToday > 0 ? Number(((succToday / totalToday) * 100).toFixed(1)) : 100,
        avgLatencyMs: Math.round(avgLatency),
        downProviders,
        failedWebhooks,
        failedRefunds,
        openReconExceptions: openExceptions,
      },
      failureAnalytics: failureBreakdown,
      alertRules: alertRules.map((r) => ({
        id: r.id,
        code: r.code,
        name: r.name,
        metricKey: r.metric_key,
        thresholdValue: Number(r.threshold_value),
        comparison: r.comparison,
        priority: r.priority,
        isEnabled: Number(r.is_enabled) === 1,
        updatedAt: r.updated_at,
      })),
      alerts: alerts.map((a) => ({
        id: a.id,
        ruleCode: a.rule_code,
        title: a.title,
        priority: a.priority,
        status: a.status,
        ownerEmail: a.owner_email,
        providerCode: a.provider_code,
        merchantId: a.merchant_id,
        observedValue: a.observed_value,
        rootCause: a.root_cause,
        resolutionNotes: a.resolution_notes,
        triggeredAt: a.triggered_at,
        resolvedAt: a.resolved_at,
      })),
    });
  }
);

opsRouter.patch(
  '/admin/ops/alert-rules/:id',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('ops:write'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      thresholdValue: z.number().min(0).max(100000).optional(),
      isEnabled: z.boolean().optional(),
      priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid alert rule update.' });
      return;
    }

    const db = getDb();
    const cur = db.prepare('SELECT * FROM ops_alert_rules WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!cur) {
      res.status(404).json({ error: 'Alert rule not found.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE ops_alert_rules SET threshold_value = ?, is_enabled = ?, priority = ?, updated_at = ? WHERE id = ?`
    ).run(
      parsed.data.thresholdValue ?? Number(cur.threshold_value),
      parsed.data.isEnabled !== undefined ? (parsed.data.isEnabled ? 1 : 0) : Number(cur.is_enabled),
      parsed.data.priority ?? String(cur.priority),
      now,
      String(req.params.id)
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      action: 'ops.alert_rule_updated',
      entityType: 'ops_alert_rule',
      entityId: String(req.params.id),
      details: parsed.data,
      ipAddress: req.ip || '',
    });

    res.json({ ok: true });
  }
);

opsRouter.patch(
  '/admin/ops/alerts/:id',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('ops:write'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      status: z.enum(['open', 'acknowledged', 'resolved']),
      ownerEmail: z.string().trim().max(180).optional(),
      rootCause: z.string().trim().max(400).optional(),
      resolutionNotes: z.string().trim().max(800).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid alert update.' });
      return;
    }

    const db = getDb();
    const cur = db.prepare('SELECT * FROM ops_alerts WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!cur) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }

    const now = new Date().toISOString();
    const resolvedAt = parsed.data.status === 'resolved' ? now : null;
    db.prepare(
      `UPDATE ops_alerts
       SET status = ?, owner_email = ?, root_cause = ?, resolution_notes = ?, resolved_at = ?
       WHERE id = ?`
    ).run(
      parsed.data.status,
      parsed.data.ownerEmail ?? req.user!.email,
      parsed.data.rootCause ?? String(cur.root_cause),
      parsed.data.resolutionNotes ?? String(cur.resolution_notes),
      resolvedAt,
      String(req.params.id)
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      action: `ops.alert_${parsed.data.status}`,
      entityType: 'ops_alert',
      entityId: String(req.params.id),
      details: parsed.data,
      ipAddress: req.ip || '',
    });

    res.json({ ok: true });
  }
);

// 3. Notifications Center (platform & merchant tenant isolated)
opsRouter.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const rows = req.user!.isPlatformAdmin
    ? (db
        .prepare("SELECT * FROM notifications WHERE recipient_scope = 'platform' ORDER BY created_at DESC LIMIT 80")
        .all() as Array<Record<string, unknown>>)
    : (db
        .prepare(
          "SELECT * FROM notifications WHERE recipient_scope = 'merchant' AND merchant_id = ? ORDER BY created_at DESC LIMIT 80"
        )
        .all(req.user!.merchantId) as Array<Record<string, unknown>>);

  res.json({
    notifications: rows.map((n) => ({
      id: n.id,
      recipientScope: n.recipient_scope,
      merchantId: n.merchant_id,
      category: n.category,
      title: n.title,
      body: n.body,
      deliveryChannel: n.delivery_channel,
      isRead: Number(n.is_read) === 1,
      createdAt: n.created_at,
    })),
  });
});

opsRouter.patch('/notifications/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const notif = db.prepare('SELECT * FROM notifications WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!notif) {
    res.status(404).json({ error: 'Notification not found.' });
    return;
  }
  if (!req.user!.isPlatformAdmin && String(notif.merchant_id) !== req.user!.merchantId) {
    res.status(403).json({ error: 'Cannot modify notifications outside your merchant scope.' });
    return;
  }
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ?').run(String(req.params.id));
  res.json({ ok: true });
});

// 4. Advanced Analytics & 15 Report Generators
const REPORT_TYPES = [
  'daily_transaction',
  'monthly_transaction',
  'merchant_gmv',
  'provider_performance',
  'payment_method',
  'failure_analysis',
  'settlement',
  'refund',
  'dispute',
  'chargeback',
  'reconciliation',
  'revenue',
  'commercial',
  'merchant_onboarding',
  'sales_performance',
] as const;

opsRouter.get(
  '/admin/reports/generate',
  requireAuth,
  requirePlatformAdmin,
  requireAnyPermission(['finance:read', 'ops:read', 'audit:read', 'crm:read']),
  (req, res) => {
    const reportType = String(req.query.type || 'daily_transaction') as (typeof REPORT_TYPES)[number];
    const format = req.query.format === 'csv' ? 'csv' : 'json';
    const db = getDb();

    let rows: Array<Record<string, unknown>> = [];
    let dataOrigin = 'Simulated sandbox telemetry';

    switch (reportType) {
      case 'daily_transaction':
      case 'monthly_transaction':
        rows = db
          .prepare(
            `SELECT substr(created_at, 1, ${reportType === 'daily_transaction' ? 10 : 7}) as period,
                    COUNT(*) as txns,
                    SUM(CASE WHEN status != 'failed' THEN 1 ELSE 0 END) as succeeded,
                    COALESCE(SUM(CASE WHEN status != 'failed' THEN amount_minor ELSE 0 END), 0) as gmv_minor
             FROM transactions GROUP BY period ORDER BY period DESC`
          )
          .all() as Array<Record<string, unknown>>;
        break;
      case 'merchant_gmv':
        rows = db
          .prepare(
            `SELECT m.name as merchant_name, m.merchant_code, COUNT(t.id) as txns,
                    COALESCE(SUM(CASE WHEN t.status != 'failed' THEN t.amount_minor ELSE 0 END), 0) as gmv_minor
             FROM merchants m LEFT JOIN transactions t ON t.merchant_id = m.id
             GROUP BY m.id`
          )
          .all() as Array<Record<string, unknown>>;
        break;
      case 'provider_performance':
        rows = db
          .prepare(
            `SELECT provider_code, COUNT(*) as txns,
                    SUM(CASE WHEN status != 'failed' THEN 1 ELSE 0 END) as succeeded,
                    COALESCE(SUM(CASE WHEN status != 'failed' THEN amount_minor ELSE 0 END), 0) as volume_minor
             FROM transactions GROUP BY provider_code`
          )
          .all() as Array<Record<string, unknown>>;
        break;
      case 'payment_method':
        rows = db
          .prepare(
            `SELECT payment_method, COUNT(*) as txns,
                    COALESCE(SUM(CASE WHEN status != 'failed' THEN amount_minor ELSE 0 END), 0) as volume_minor
             FROM transactions GROUP BY payment_method`
          )
          .all() as Array<Record<string, unknown>>;
        break;
      case 'failure_analysis':
        rows = db
          .prepare(
            `SELECT COALESCE(failure_category, 'Unknown or unmapped error') as failure_category, provider_code, COUNT(*) as count
             FROM transactions WHERE status = 'failed' GROUP BY failure_category, provider_code`
          )
          .all() as Array<Record<string, unknown>>;
        break;
      case 'settlement':
        rows = db.prepare('SELECT * FROM settlements ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
        break;
      case 'refund':
        rows = db.prepare('SELECT * FROM refunds ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
        break;
      case 'dispute':
      case 'chargeback':
        rows = db.prepare('SELECT * FROM disputes ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
        break;
      case 'reconciliation':
        rows = db.prepare('SELECT * FROM reconciliation_records ORDER BY reconciled_at DESC').all() as Array<
          Record<string, unknown>
        >;
        break;
      case 'revenue':
        rows = db.prepare('SELECT * FROM revenue_ledger ORDER BY recorded_at DESC').all() as Array<Record<string, unknown>>;
        break;
      case 'commercial':
        rows = db.prepare('SELECT * FROM commercial_plans ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
        dataOrigin = 'Internal commercial rules & planning rates';
        break;
      case 'merchant_onboarding':
        rows = db.prepare('SELECT id, merchant_id, brand_name, status, current_step, risk_classification, updated_at FROM merchant_onboarding_apps').all() as Array<
          Record<string, unknown>
        >;
        dataOrigin = 'Real internal workflow state';
        break;
      case 'sales_performance':
        rows = db.prepare('SELECT * FROM sales_targets').all() as Array<Record<string, unknown>>;
        dataOrigin = 'CRM pipeline & planning targets';
        break;
    }

    if (format === 'csv') {
      const headers = rows.length > 0 ? Object.keys(rows[0]) : ['notice'];
      const lines = [headers.join(',')];
      for (const r of rows) {
        lines.push(headers.map((h) => csvSafeCell(r[h])).join(','));
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="quickpay-${reportType}-report.csv"`);
      res.send(lines.join('\n'));
      return;
    }

    res.json({
      reportType,
      dataOrigin,
      generatedAt: new Date().toISOString(),
      rows,
    });
  }
);
