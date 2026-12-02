import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requirePermission,
  requirePlatformAdmin,
  resolveScopedMerchantId,
} from '../auth/middleware.ts';
import { writeAuditLog } from '../services/auditService.ts';
import { parseCsvText } from '../services/csvService.ts';

export const financeAdvancedRouter = Router();

function mapDisputeRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    transactionId: String(r.transaction_id),
    merchantId: String(r.merchant_id),
    merchantName: r.merchant_name ? String(r.merchant_name) : undefined,
    providerCode: String(r.provider_code),
    reason: String(r.reason),
    amountMinor: Number(r.amount_minor),
    currency: String(r.currency),
    disputeDate: String(r.dispute_date),
    responseDeadline: String(r.response_deadline),
    stage: String(r.stage),
    evidenceRequired: String(r.evidence_required || ''),
    evidenceDocIds: JSON.parse(String(r.evidence_doc_ids_json || '[]')),
    merchantResponse: String(r.merchant_response || ''),
    providerResponse: String(r.provider_response || ''),
    finalOutcome: String(r.final_outcome || ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

// ---------- 1. DISPUTES & CHARGEBACKS ----------
financeAdvancedRouter.get(
  '/merchant/disputes',
  requireAuth,
  requirePermission('merchant:read'),
  (req: AuthenticatedRequest, res) => {
    const reqMerId = typeof req.query.merchantId === 'string' ? req.query.merchantId.trim() : undefined;
    const merchantId = resolveScopedMerchantId(req, res, reqMerId);
    if (!merchantId) return;

    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM disputes WHERE merchant_id = ? ORDER BY created_at DESC')
      .all(merchantId) as Array<Record<string, unknown>>;

    res.json({ disputes: rows.map(mapDisputeRow) });
  }
);

financeAdvancedRouter.post(
  '/merchant/disputes/:id/respond',
  requireAuth,
  requirePermission('disputes:write'),
  (req: AuthenticatedRequest, res) => {
    const reqMerId = typeof req.query.merchantId === 'string' ? req.query.merchantId.trim() : undefined;
    const merchantId = resolveScopedMerchantId(req, res, reqMerId);
    if (!merchantId) return;

    const schema = z.object({
      merchantResponse: z.string().trim().min(5).max(1000),
      evidenceDocIds: z.array(z.string()).optional().default([]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide merchantResponse (min 5 chars).' });
      return;
    }

    const db = getDb();
    const cur = db
      .prepare('SELECT * FROM disputes WHERE id = ? AND merchant_id = ?')
      .get(req.params.id, merchantId) as Record<string, unknown> | undefined;
    if (!cur) {
      res.status(404).json({ error: 'Dispute not found for this merchant.' });
      return;
    }

    const now = new Date().toISOString();
    const existingDocs = JSON.parse(String(cur.evidence_doc_ids_json || '[]')) as string[];
    const mergedDocs = Array.from(new Set([...existingDocs, ...parsed.data.evidenceDocIds]));

    db.prepare(
      `UPDATE disputes
       SET merchant_response = ?, evidence_doc_ids_json = ?, stage = 'evidence_submitted', updated_at = ?
       WHERE id = ?`
    ).run(parsed.data.merchantResponse, JSON.stringify(mergedDocs), now, String(cur.id));

    db.prepare(
      `INSERT INTO dispute_events (id, dispute_id, actor_email, stage, note, created_at)
       VALUES (?, ?, ?, 'evidence_submitted', ?, ?)`
    ).run(`de_${crypto.randomBytes(6).toString('hex')}`, String(cur.id), req.user!.email, parsed.data.merchantResponse, now);

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId,
      action: 'dispute.evidence_submitted',
      entityType: 'dispute',
      entityId: String(cur.id),
      ipAddress: req.ip || '',
    });

    res.json({ ok: true, stage: 'evidence_submitted' });
  }
);

financeAdvancedRouter.get(
  '/admin/disputes',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('finance:read'),
  (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT d.*, m.name as merchant_name
         FROM disputes d
         JOIN merchants m ON m.id = d.merchant_id
         ORDER BY d.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const txnTotal = (db.prepare('SELECT COUNT(*) as cnt FROM transactions WHERE status != \'failed\'').get() as { cnt: number }).cnt;
    const openExposure = rows
      .filter((r) => !['won', 'reversed', 'closed'].includes(String(r.stage)))
      .reduce((acc, r) => acc + Number(r.amount_minor), 0);

    res.json({
      disputes: rows.map(mapDisputeRow),
      metrics: {
        totalDisputes: rows.length,
        openExposureMinor: openExposure,
        disputeRatioPct: txnTotal > 0 ? Number(((rows.length / txnTotal) * 100).toFixed(2)) : 0,
      },
    });
  }
);

financeAdvancedRouter.post(
  '/admin/disputes',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('finance:write'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      transactionId: z.string().trim().min(3),
      reason: z.string().trim().min(5).max(300),
      evidenceRequired: z.string().trim().max(400).default('Order invoice and delivery proof'),
      responseDeadlineDays: z.number().int().min(1).max(30).default(5),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide transactionId and dispute reason.' });
      return;
    }

    const db = getDb();
    const txn = db
      .prepare('SELECT * FROM transactions WHERE id = ?')
      .get(parsed.data.transactionId) as Record<string, unknown> | undefined;
    if (!txn) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }

    const id = `dsp_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const deadline = new Date(Date.now() + parsed.data.responseDeadlineDays * 86400_000).toISOString().slice(0, 10);

    db.prepare(
      `INSERT INTO disputes
        (id, transaction_id, merchant_id, provider_code, reason, amount_minor, currency, dispute_date, response_deadline, stage, evidence_required, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'evidence_requested', ?, ?, ?)`
    ).run(
      id,
      String(txn.id),
      String(txn.merchant_id),
      String(txn.provider_code),
      parsed.data.reason,
      Number(txn.amount_minor),
      String(txn.currency),
      now.slice(0, 10),
      deadline,
      parsed.data.evidenceRequired,
      now,
      now
    );

    db.prepare(
      `INSERT INTO notifications (id, recipient_scope, merchant_id, category, title, body, delivery_channel, created_at)
       VALUES (?, 'merchant', ?, 'dispute', ?, ?, 'in_app_simulated', ?)`
    ).run(
      `notif_${crypto.randomBytes(6).toString('hex')}`,
      String(txn.merchant_id),
      `New Dispute #${id} opened`,
      `Evidence requested by ${deadline}: ${parsed.data.reason}`,
      now
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId: String(txn.merchant_id),
      action: 'dispute.created',
      entityType: 'dispute',
      entityId: id,
      ipAddress: req.ip || '',
    });

    res.status(201).json({ id });
  }
);

financeAdvancedRouter.patch(
  '/admin/disputes/:id',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('finance:write'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      stage: z.enum([
        'dispute_received', 'merchant_notified', 'evidence_requested', 'evidence_submitted',
        'under_provider_review', 'won', 'lost', 'reversed', 'closed',
      ]),
      providerResponse: z.string().trim().max(500).optional(),
      finalOutcome: z.string().trim().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid dispute stage update.' });
      return;
    }

    const db = getDb();
    const cur = db.prepare('SELECT * FROM disputes WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!cur) {
      res.status(404).json({ error: 'Dispute not found.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE disputes
       SET stage = ?, provider_response = COALESCE(?, provider_response), final_outcome = COALESCE(?, final_outcome), updated_at = ?
       WHERE id = ?`
    ).run(
      parsed.data.stage,
      parsed.data.providerResponse ?? null,
      parsed.data.finalOutcome ?? null,
      now,
      String(req.params.id)
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId: String(cur.merchant_id),
      action: `dispute.${parsed.data.stage}`,
      entityType: 'dispute',
      entityId: String(req.params.id),
      ipAddress: req.ip || '',
    });

    res.json({ ok: true });
  }
);

// ---------- 2. RECONCILIATION CSV ENGINE & EXCEPTIONS ----------
financeAdvancedRouter.get(
  '/admin/reconciliation/exceptions',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('finance:read'),
  (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT e.*, m.name as merchant_name
         FROM reconciliation_exceptions e
         JOIN merchants m ON m.id = e.merchant_id
         ORDER BY e.created_at DESC LIMIT 200`
      )
      .all() as Array<Record<string, unknown>>;

    const batches = db
      .prepare('SELECT * FROM reconciliation_batches ORDER BY created_at DESC LIMIT 25')
      .all();

    res.json({
      exceptions: rows.map((e) => ({
        id: e.id,
        batchId: e.batch_id,
        merchantId: e.merchant_id,
        merchantName: e.merchant_name,
        transactionId: e.transaction_id,
        providerCode: e.provider_code,
        exceptionType: e.exception_type,
        differenceMinor: Number(e.difference_minor),
        reason: e.reason,
        assignedOwnerEmail: e.assigned_owner_email,
        investigationStatus: e.investigation_status,
        resolutionNotes: e.resolution_notes,
        resolvedAt: e.resolved_at,
        createdAt: e.created_at,
      })),
      batches,
    });
  }
);

financeAdvancedRouter.post(
  '/admin/reconciliation/import-csv',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('finance:write'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      providerCode: z.string().trim().min(2).max(40),
      csvText: z.string().min(5).max(500_000),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide providerCode and CSV report payload.' });
      return;
    }

    const { rows } = parseCsvText(parsed.data.csvText);
    if (rows.length === 0) {
      res.status(400).json({ error: 'No rows found in uploaded reconciliation CSV.' });
      return;
    }

    const db = getDb();
    const now = new Date().toISOString();
    const batchId = `rb_${crypto.randomBytes(6).toString('hex')}`;
    let matchedRows = 0;
    let exceptionRows = 0;

    const findTxn = db.prepare(
      `SELECT id, merchant_id, net_amount_minor, amount_minor, status
       FROM transactions
       WHERE id = ? OR provider_txn_id = ?
       LIMIT 1`
    );
    const defaultMerchant = (db.prepare('SELECT id FROM merchants LIMIT 1').get() as { id: string }).id;

    db.exec('BEGIN;');
    try {
      db.prepare(
        `INSERT INTO reconciliation_batches (id, provider_code, source_type, total_rows, matched_rows, exception_rows, uploaded_by_email, created_at)
         VALUES (?, ?, 'csv_import', ?, 0, 0, ?, ?)`
      ).run(batchId, parsed.data.providerCode, rows.length, req.user!.email, now);

      for (const r of rows) {
        const refId = (r.transaction_id || r.provider_txn_id || '').trim();
        const settledMajorOrMinor = Number(r.settled_amount_minor ?? (Number(r.settled_amount_inr || 0) * 100));
        const settledMinor = Number.isFinite(settledMajorOrMinor) ? Math.round(settledMajorOrMinor) : 0;
        const internal = findTxn.get(refId, refId) as
          | { id: string; merchant_id: string; net_amount_minor: number; amount_minor: number; status: string }
          | undefined;

        if (!internal) {
          exceptionRows += 1;
          db.prepare(
            `INSERT INTO reconciliation_exceptions
              (id, batch_id, merchant_id, transaction_id, provider_code, exception_type, difference_minor, reason, assigned_owner_email, investigation_status, created_at)
             VALUES (?, ?, ?, NULL, ?, 'missing_internal', ?, ?, '', 'open', ?)`
          ).run(
            `exc_${crypto.randomBytes(6).toString('hex')}`,
            batchId,
            defaultMerchant,
            parsed.data.providerCode,
            settledMinor,
            `Provider report references "${refId || 'unknown'}" with no matching QUICKPAY transaction.`,
            now
          );
          continue;
        }

        const diff = internal.net_amount_minor - settledMinor;
        if (Math.abs(diff) === 0 && internal.status === 'captured') {
          matchedRows += 1;
          db.prepare(
            `UPDATE reconciliation_records
             SET match_status = 'matched', settled_amount_minor = ?, variance_minor = 0, notes = ?, reconciled_at = ?
             WHERE transaction_id = ?`
          ).run(settledMinor, `Matched via batch ${batchId}`, now, internal.id);
        } else {
          exceptionRows += 1;
          const excType = internal.status !== 'captured' ? 'status_mismatch' : 'amount_mismatch';
          db.prepare(
            `UPDATE reconciliation_records
             SET match_status = 'variance', settled_amount_minor = ?, variance_minor = ?, notes = ?, reconciled_at = ?
             WHERE transaction_id = ?`
          ).run(settledMinor, diff, `Unresolved discrepancy in batch ${batchId}`, now, internal.id);

          db.prepare(
            `INSERT INTO reconciliation_exceptions
              (id, batch_id, merchant_id, transaction_id, provider_code, exception_type, difference_minor, reason, assigned_owner_email, investigation_status, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, '', 'open', ?)`
          ).run(
            `exc_${crypto.randomBytes(6).toString('hex')}`,
            batchId,
            internal.merchant_id,
            internal.id,
            parsed.data.providerCode,
            excType,
            diff,
            `Expected net ${internal.net_amount_minor} minor vs CSV settled ${settledMinor} minor.`,
            now
          );
        }
      }

      db.prepare('UPDATE reconciliation_batches SET matched_rows = ?, exception_rows = ? WHERE id = ?').run(
        matchedRows,
        exceptionRows,
        batchId
      );
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      action: 'reconciliation.csv_imported',
      entityType: 'reconciliation_batch',
      entityId: batchId,
      details: { totalRows: rows.length, matchedRows, exceptionRows },
      ipAddress: req.ip || '',
    });

    res.status(201).json({ batchId, totalRows: rows.length, matchedRows, exceptionRows });
  }
);

financeAdvancedRouter.patch(
  '/admin/reconciliation/exceptions/:id',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('finance:write'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      assignedOwnerEmail: z.string().trim().max(180).optional(),
      investigationStatus: z.enum(['open', 'investigating', 'resolved', 'escalated']),
      resolutionNotes: z.string().trim().max(800).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid exception update.' });
      return;
    }

    const db = getDb();
    const cur = db
      .prepare('SELECT * FROM reconciliation_exceptions WHERE id = ?')
      .get(req.params.id) as Record<string, unknown> | undefined;
    if (!cur) {
      res.status(404).json({ error: 'Reconciliation exception not found.' });
      return;
    }

    const now = new Date().toISOString();
    const resolvedAt = parsed.data.investigationStatus === 'resolved' ? now : null;
    db.prepare(
      `UPDATE reconciliation_exceptions
       SET assigned_owner_email = COALESCE(?, assigned_owner_email),
           investigation_status = ?,
           resolution_notes = ?,
           resolved_at = ?
       WHERE id = ?`
    ).run(
      parsed.data.assignedOwnerEmail ?? null,
      parsed.data.investigationStatus,
      parsed.data.resolutionNotes,
      resolvedAt,
      String(req.params.id)
    );

    if (parsed.data.investigationStatus === 'resolved' && cur.transaction_id) {
      db.prepare(
        `UPDATE reconciliation_records SET match_status = 'matched', notes = ?, reconciled_at = ? WHERE transaction_id = ?`
      ).run(`Exception resolved: ${parsed.data.resolutionNotes}`, now, String(cur.transaction_id));
    }

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId: String(cur.merchant_id),
      action: `reconciliation.exception_${parsed.data.investigationStatus}`,
      entityType: 'reconciliation_exception',
      entityId: String(req.params.id),
      details: parsed.data,
      ipAddress: req.ip || '',
    });

    res.json({ ok: true });
  }
);

// ---------- 3. COMMERCIAL PLANS & REVENUE LEDGER ----------
financeAdvancedRouter.get(
  '/admin/commercials',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('commercials:read'),
  (_req, res) => {
    const db = getDb();
    const plans = db
      .prepare(
        `SELECT cp.*, m.name as merchant_name
         FROM commercial_plans cp
         JOIN merchants m ON m.id = cp.merchant_id
         ORDER BY cp.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const revTotals = db
      .prepare(
        `SELECT
           COALESCE(SUM(eligible_gmv_minor), 0) as eligible_gmv_minor,
           COALESCE(SUM(provider_cost_minor), 0) as provider_cost_minor,
           COALESCE(SUM(merchant_charge_minor), 0) as merchant_charge_minor,
           COALESCE(SUM(quickpay_revenue_minor), 0) as quickpay_revenue_minor,
           COALESCE(SUM(tax_minor), 0) as tax_minor,
           COALESCE(SUM(CASE WHEN commission_status = 'earned' THEN quickpay_revenue_minor ELSE 0 END), 0) as earned_commission_minor,
           COALESCE(SUM(CASE WHEN commission_status IN ('expected','pending') THEN quickpay_revenue_minor ELSE 0 END), 0) as pending_commission_minor
         FROM revenue_ledger`
      )
      .get() as Record<string, number>;

    const byMerchant = db
      .prepare(
        `SELECT rl.merchant_id, m.name as merchant_name,
                COALESCE(SUM(rl.eligible_gmv_minor), 0) as gmv_minor,
                COALESCE(SUM(rl.quickpay_revenue_minor), 0) as revenue_minor
         FROM revenue_ledger rl
         JOIN merchants m ON m.id = rl.merchant_id
         GROUP BY rl.merchant_id`
      )
      .all();

    const byProvider = db
      .prepare(
        `SELECT provider_code,
                COALESCE(SUM(eligible_gmv_minor), 0) as gmv_minor,
                COALESCE(SUM(quickpay_revenue_minor), 0) as revenue_minor
         FROM revenue_ledger
         GROUP BY provider_code`
      )
      .all();

    res.json({
      plans: plans.map((p) => ({
        id: p.id,
        merchantId: p.merchant_id,
        merchantName: p.merchant_name,
        providerCode: p.provider_code,
        paymentMethod: p.payment_method,
        txnCategory: p.txn_category,
        providerCostBps: Number(p.provider_cost_bps),
        merchantPriceBps: Number(p.merchant_price_bps),
        quickpayMarkupBps: Number(p.quickpay_markup_bps),
        revenueSharePct: Number(p.revenue_share_pct),
        taxPct: Number(p.tax_pct),
        tierRuleSummary: p.tier_rule_summary,
        effectiveDate: p.effective_date,
        expiryDate: p.expiry_date,
        approvalStatus: p.approval_status,
        approvedByEmail: p.approved_by_email,
        versionNumber: Number(p.version_number),
        createdAt: p.created_at,
      })),
      revenueSummary: revTotals,
      byMerchant,
      byProvider,
    });
  }
);

financeAdvancedRouter.post(
  '/admin/commercials',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('commercials:write'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      merchantId: z.string().trim().min(3),
      providerCode: z.string().trim().min(2),
      paymentMethod: z.enum(['all', 'upi', 'card', 'netbanking', 'wallet']).default('all'),
      txnCategory: z.string().trim().max(80).default('Domestic Standard'),
      providerCostBps: z.number().int().min(0).max(1000),
      merchantPriceBps: z.number().int().min(0).max(1500),
      tierRuleSummary: z.string().trim().max(240).default('Custom tiered sandbox margin plan'),
      effectiveDate: z.string().trim().min(8).max(20),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid commercial plan configuration.' });
      return;
    }

    const d = parsed.data;
    if (d.merchantPriceBps < d.providerCostBps) {
      res.status(400).json({ error: 'Merchant price bps must be >= provider cost bps.' });
      return;
    }

    const db = getDb();
    const maxVer = db
      .prepare(
        `SELECT COALESCE(MAX(version_number), 0) as mv FROM commercial_plans
         WHERE merchant_id = ? AND provider_code = ? AND payment_method = ?`
      )
      .get(d.merchantId, d.providerCode, d.paymentMethod) as { mv: number };

    const id = `cpl_${crypto.randomBytes(6).toString('hex')}`;
    const markupBps = d.merchantPriceBps - d.providerCostBps;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO commercial_plans
        (id, merchant_id, provider_code, payment_method, txn_category, provider_cost_bps, merchant_price_bps, quickpay_markup_bps, tier_rule_summary, effective_date, approval_status, version_number, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_approval', ?, ?)`
    ).run(
      id,
      d.merchantId,
      d.providerCode,
      d.paymentMethod,
      d.txnCategory,
      d.providerCostBps,
      d.merchantPriceBps,
      markupBps,
      d.tierRuleSummary,
      d.effectiveDate,
      maxVer.mv + 1,
      now
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId: d.merchantId,
      action: 'commercial_plan.created',
      entityType: 'commercial_plan',
      entityId: id,
      details: { markupBps, version: maxVer.mv + 1 },
      ipAddress: req.ip || '',
    });

    res.status(201).json({ id, quickpayMarkupBps: markupBps, versionNumber: maxVer.mv + 1 });
  }
);

financeAdvancedRouter.patch(
  '/admin/commercials/:id/approve',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('commercials:write'),
  (req: AuthenticatedRequest, res) => {
    const db = getDb();
    const plan = db.prepare('SELECT * FROM commercial_plans WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!plan) {
      res.status(404).json({ error: 'Commercial plan not found.' });
      return;
    }

    db.exec('BEGIN;');
    try {
      db.prepare(
        `UPDATE commercial_plans SET approval_status = 'superseded'
         WHERE merchant_id = ? AND provider_code = ? AND payment_method = ? AND id != ? AND approval_status = 'approved'`
      ).run(
        String(plan.merchant_id),
        String(plan.provider_code),
        String(plan.payment_method),
        String(plan.id)
      );

      db.prepare(
        `UPDATE commercial_plans SET approval_status = 'approved', approved_by_email = ? WHERE id = ?`
      ).run(req.user!.email, String(plan.id));
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId: String(plan.merchant_id),
      action: 'commercial_plan.approved',
      entityType: 'commercial_plan',
      entityId: String(plan.id),
      ipAddress: req.ip || '',
    });

    res.json({ ok: true });
  }
);
