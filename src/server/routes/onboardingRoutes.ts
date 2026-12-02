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
import { encryptVaultSecret, maskBankAccount, maskPanNumber } from '../services/vaultService.ts';

export const onboardingRouter = Router();

function mapOnboardingRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    merchantId: String(r.merchant_id),
    merchantName: r.merchant_name ? String(r.merchant_name) : undefined,
    currentStep: Number(r.current_step),
    status: String(r.status),
    legalEntityName: String(r.legal_entity_name || ''),
    brandName: String(r.brand_name || ''),
    constitution: String(r.constitution || 'Private Limited'),
    registeredAddress: String(r.registered_address || ''),
    websiteUrl: String(r.website_url || ''),
    industryCategory: String(r.industry_category || ''),
    incorporationDate: String(r.incorporation_date || ''),
    gstStatus: String(r.gst_status || 'Registered'),
    gstin: String(r.gstin || ''),
    panMasked: String(r.pan_masked || ''),
    cinLlpin: String(r.cin_llpin || ''),
    repName: String(r.rep_name || ''),
    repDesignation: String(r.rep_designation || ''),
    repEmail: String(r.rep_email || ''),
    repPhone: String(r.rep_phone || ''),
    repAuthorisationStatus: String(r.rep_authorisation_status || 'pending'),
    bankAccountHolder: String(r.bank_account_holder || ''),
    bankName: String(r.bank_name || ''),
    bankAccountMasked: String(r.bank_account_masked || ''),
    bankAccountType: String(r.bank_account_type || 'Current'),
    bankIfsc: String(r.bank_ifsc || ''),
    bankVerificationStatus: String(r.bank_verification_status || 'pending'),
    riskClassification: String(r.risk_classification || 'medium'),
    riskChecklist: JSON.parse(String(r.risk_checklist_json || '{}')),
    activationChecklist: JSON.parse(String(r.activation_checklist_json || '{}')),
    submittedByUserId: r.submitted_by_user_id ? String(r.submitted_by_user_id) : null,
    reviewerUserId: r.reviewer_user_id ? String(r.reviewer_user_id) : null,
    reviewerRemarks: String(r.reviewer_remarks || ''),
    approvedAt: r.approved_at ? String(r.approved_at) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

// Merchant-facing onboarding dossier (never exposes bank_account_encrypted)
onboardingRouter.get(
  '/merchant/onboarding',
  requireAuth,
  requirePermission('merchant:read'),
  (req: AuthenticatedRequest, res) => {
    const reqMerId = typeof req.query.merchantId === 'string' ? req.query.merchantId.trim() : undefined;
    const merchantId = resolveScopedMerchantId(req, res, reqMerId);
    if (!merchantId) return;

    const db = getDb();
    let appRow = db
      .prepare(
        `SELECT a.*, m.name as merchant_name FROM merchant_onboarding_apps a
         JOIN merchants m ON m.id = a.merchant_id
         WHERE a.merchant_id = ?`
      )
      .get(merchantId) as Record<string, unknown> | undefined;

    if (!appRow) {
      const mer = db.prepare('SELECT id, name, business_type, support_email FROM merchants WHERE id = ?').get(merchantId) as {
        id: string;
        name: string;
        business_type: string;
        support_email: string;
      };
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO merchant_onboarding_apps
          (id, merchant_id, current_step, status, legal_entity_name, brand_name, industry_category, rep_email, created_at, updated_at)
         VALUES (?, ?, 1, 'draft', ?, ?, ?, ?, ?, ?)`
      ).run(`onb_${crypto.randomBytes(6).toString('hex')}`, merchantId, mer.name, mer.name, mer.business_type, mer.support_email, now, now);

      appRow = db
        .prepare(
          `SELECT a.*, m.name as merchant_name FROM merchant_onboarding_apps a
           JOIN merchants m ON m.id = a.merchant_id
           WHERE a.merchant_id = ?`
        )
        .get(merchantId) as Record<string, unknown>;
    }

    res.json({ application: mapOnboardingRow(appRow) });
  }
);

const merchantOnboardingUpdateSchema = z.object({
  currentStep: z.number().int().min(1).max(7).optional(),
  submitForReview: z.boolean().optional(),
  legalEntityName: z.string().trim().max(160).optional(),
  brandName: z.string().trim().max(120).optional(),
  constitution: z.string().trim().max(80).optional(),
  registeredAddress: z.string().trim().max(300).optional(),
  websiteUrl: z.string().trim().max(240).optional(),
  industryCategory: z.string().trim().max(120).optional(),
  incorporationDate: z.string().trim().max(30).optional(),
  gstStatus: z.string().trim().max(40).optional(),
  gstin: z.string().trim().max(20).optional(),
  panNumber: z.string().trim().max(20).optional(),
  cinLlpin: z.string().trim().max(30).optional(),
  repName: z.string().trim().max(120).optional(),
  repDesignation: z.string().trim().max(80).optional(),
  repEmail: z.string().trim().max(180).optional(),
  repPhone: z.string().trim().max(30).optional(),
  bankAccountHolder: z.string().trim().max(120).optional(),
  bankName: z.string().trim().max(120).optional(),
  bankAccountNumber: z.string().trim().max(40).optional(),
  bankAccountType: z.string().trim().max(40).optional(),
  bankIfsc: z.string().trim().max(20).optional(),
});

onboardingRouter.put(
  '/merchant/onboarding',
  requireAuth,
  requirePermission('profile:write'),
  (req: AuthenticatedRequest, res) => {
    const reqMerId = typeof req.query.merchantId === 'string' ? req.query.merchantId.trim() : undefined;
    const merchantId = resolveScopedMerchantId(req, res, reqMerId);
    if (!merchantId) return;

    const parsed = merchantOnboardingUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid onboarding details.' });
      return;
    }

    const db = getDb();
    const cur = db
      .prepare('SELECT * FROM merchant_onboarding_apps WHERE merchant_id = ?')
      .get(merchantId) as Record<string, unknown> | undefined;
    if (!cur) {
      res.status(404).json({ error: 'Onboarding application not initialized.' });
      return;
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    const panMasked = d.panNumber ? maskPanNumber(d.panNumber) : String(cur.pan_masked || '');
    const bankMasked = d.bankAccountNumber
      ? maskBankAccount(d.bankAccountNumber)
      : String(cur.bank_account_masked || '');
    const bankEnc = d.bankAccountNumber
      ? encryptVaultSecret(d.bankAccountNumber)
      : String(cur.bank_account_encrypted || '');
    const newStatus = d.submitForReview ? 'submitted' : String(cur.status);

    db.prepare(
      `UPDATE merchant_onboarding_apps
       SET current_step = ?, status = ?, legal_entity_name = ?, brand_name = ?, constitution = ?,
           registered_address = ?, website_url = ?, industry_category = ?, incorporation_date = ?,
           gst_status = ?, gstin = ?, pan_masked = ?, cin_llpin = ?,
           rep_name = ?, rep_designation = ?, rep_email = ?, rep_phone = ?,
           bank_account_holder = ?, bank_name = ?, bank_account_encrypted = ?, bank_account_masked = ?,
           bank_account_type = ?, bank_ifsc = ?, submitted_by_user_id = ?, updated_at = ?
       WHERE merchant_id = ?`
    ).run(
      d.currentStep ?? Number(cur.current_step),
      newStatus,
      d.legalEntityName ?? String(cur.legal_entity_name),
      d.brandName ?? String(cur.brand_name),
      d.constitution ?? String(cur.constitution),
      d.registeredAddress ?? String(cur.registered_address),
      d.websiteUrl ?? String(cur.website_url),
      d.industryCategory ?? String(cur.industry_category),
      d.incorporationDate ?? String(cur.incorporation_date),
      d.gstStatus ?? String(cur.gst_status),
      d.gstin ?? String(cur.gstin),
      panMasked,
      d.cinLlpin ?? String(cur.cin_llpin),
      d.repName ?? String(cur.rep_name),
      d.repDesignation ?? String(cur.rep_designation),
      d.repEmail ?? String(cur.rep_email),
      d.repPhone ?? String(cur.rep_phone),
      d.bankAccountHolder ?? String(cur.bank_account_holder),
      d.bankName ?? String(cur.bank_name),
      bankEnc,
      bankMasked,
      d.bankAccountType ?? String(cur.bank_account_type),
      (d.bankIfsc ?? String(cur.bank_ifsc)).toUpperCase(),
      req.user!.id,
      now,
      merchantId
    );

    if (d.submitForReview) {
      db.prepare(
        `INSERT INTO notifications (id, recipient_scope, merchant_id, category, title, body, delivery_channel, created_at)
         VALUES (?, 'platform', ?, 'onboarding', ?, ?, 'in_app_simulated', ?)`
      ).run(
        `notif_${crypto.randomBytes(6).toString('hex')}`,
        merchantId,
        `Onboarding submitted by ${d.brandName || cur.brand_name}`,
        'Merchant KYC application is ready for review.',
        now
      );
    }

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId,
      action: d.submitForReview ? 'onboarding.submitted' : 'onboarding.updated',
      entityType: 'merchant_onboarding_app',
      entityId: String(cur.id),
      ipAddress: req.ip || '',
    });

    const updated = db
      .prepare(
        `SELECT a.*, m.name as merchant_name FROM merchant_onboarding_apps a
         JOIN merchants m ON m.id = a.merchant_id
         WHERE a.merchant_id = ?`
      )
      .get(merchantId) as Record<string, unknown>;
    res.json({ application: mapOnboardingRow(updated) });
  }
);

// Internal Platform Onboarding & KYC Review endpoints
onboardingRouter.get(
  '/admin/onboarding',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('onboarding:read'),
  (_req, res) => {
    const db = getDb();
    const apps = db
      .prepare(
        `SELECT a.*, m.name as merchant_name, m.onboarding_status as merchant_status
         FROM merchant_onboarding_apps a
         JOIN merchants m ON m.id = a.merchant_id
         ORDER BY a.updated_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const reviews = db
      .prepare('SELECT * FROM kyc_reviews ORDER BY created_at DESC LIMIT 100')
      .all() as Array<Record<string, unknown>>;

    res.json({
      applications: apps.map((a) => ({
        ...mapOnboardingRow(a),
        merchantStatus: String(a.merchant_status),
      })),
      reviews: reviews.map((r) => ({
        id: r.id,
        onboardingAppId: r.onboarding_app_id,
        merchantId: r.merchant_id,
        reviewerEmail: r.reviewer_email,
        decision: r.decision,
        riskClassification: r.risk_classification,
        remarks: r.remarks,
        createdAt: r.created_at,
      })),
    });
  }
);

const kycReviewSchema = z.object({
  decision: z.enum(['in_review', 'changes_requested', 'approved', 'rejected']),
  riskClassification: z.enum(['low', 'medium', 'high']).optional(),
  bankVerificationStatus: z.enum(['pending', 'verified', 'rejected']).optional(),
  riskChecklist: z.record(z.string(), z.boolean()).optional(),
  activationChecklist: z.record(z.string(), z.boolean()).optional(),
  remarks: z.string().trim().min(3).max(800),
});

onboardingRouter.patch(
  '/admin/onboarding/:merchantId/review',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('kyc:review'),
  (req: AuthenticatedRequest, res) => {
    const parsed = kycReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide decision and review remarks (min 3 chars).' });
      return;
    }

    // Final approval / rejection requires explicit kyc:approve permission
    if (
      (parsed.data.decision === 'approved' || parsed.data.decision === 'rejected') &&
      !req.user!.permissions.includes('kyc:approve')
    ) {
      res.status(403).json({
        error: 'Only authorized KYC Reviewers, Founders, or Super Admins may approve or reject applications.',
      });
      return;
    }

    const db = getDb();
    const merchantId = String(req.params.merchantId);
    const cur = db
      .prepare('SELECT * FROM merchant_onboarding_apps WHERE merchant_id = ?')
      .get(merchantId) as Record<string, unknown> | undefined;

    if (!cur) {
      res.status(404).json({ error: 'Onboarding application not found.' });
      return;
    }

    // Separation of duties: reviewer cannot approve their own submission
    if (
      parsed.data.decision === 'approved' &&
      cur.submitted_by_user_id &&
      String(cur.submitted_by_user_id) === req.user!.id
    ) {
      res.status(403).json({
        error: 'Separation of duties violation: KYC reviewer cannot approve their own submitted application.',
      });
      return;
    }

    const now = new Date().toISOString();
    const riskCls = parsed.data.riskClassification ?? String(cur.risk_classification);
    const bankVer = parsed.data.bankVerificationStatus ?? String(cur.bank_verification_status);
    const riskJson = parsed.data.riskChecklist
      ? JSON.stringify(parsed.data.riskChecklist)
      : String(cur.risk_checklist_json || '{}');
    const actJson = parsed.data.activationChecklist
      ? JSON.stringify(parsed.data.activationChecklist)
      : String(cur.activation_checklist_json || '{}');

    db.exec('BEGIN;');
    try {
      db.prepare(
        `UPDATE merchant_onboarding_apps
         SET status = ?, current_step = CASE WHEN ? = 'approved' THEN 7 ELSE current_step END,
             risk_classification = ?, bank_verification_status = ?,
             risk_checklist_json = ?, activation_checklist_json = ?,
             reviewer_user_id = ?, reviewer_remarks = ?,
             approved_at = CASE WHEN ? = 'approved' THEN ? ELSE approved_at END,
             updated_at = ?
         WHERE merchant_id = ?`
      ).run(
        parsed.data.decision,
        parsed.data.decision,
        riskCls,
        bankVer,
        riskJson,
        actJson,
        req.user!.id,
        parsed.data.remarks,
        parsed.data.decision,
        now,
        now,
        merchantId
      );

      db.prepare(
        `INSERT INTO kyc_reviews (id, onboarding_app_id, merchant_id, reviewer_user_id, reviewer_email, decision, risk_classification, remarks, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `kyc_${crypto.randomBytes(6).toString('hex')}`,
        String(cur.id),
        merchantId,
        req.user!.id,
        req.user!.email,
        parsed.data.decision,
        riskCls,
        parsed.data.remarks,
        now
      );

      if (parsed.data.decision === 'approved') {
        db.prepare(`UPDATE merchants SET onboarding_status = 'sandbox_active', updated_at = ? WHERE id = ?`).run(
          now,
          merchantId
        );
      } else if (parsed.data.decision === 'rejected') {
        db.prepare(`UPDATE merchants SET onboarding_status = 'suspended', updated_at = ? WHERE id = ?`).run(
          now,
          merchantId
        );
      }

      db.prepare(
        `INSERT INTO notifications (id, recipient_scope, merchant_id, category, title, body, delivery_channel, created_at)
         VALUES (?, 'merchant', ?, 'kyc', ?, ?, 'in_app_simulated', ?)`
      ).run(
        `notif_${crypto.randomBytes(6).toString('hex')}`,
        merchantId,
        `Onboarding status updated: ${parsed.data.decision.replace('_', ' ')}`,
        parsed.data.remarks,
        now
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
      merchantId,
      action: `onboarding.kyc_${parsed.data.decision}`,
      entityType: 'merchant_onboarding_app',
      entityId: String(cur.id),
      details: { decision: parsed.data.decision, riskClassification: riskCls },
      ipAddress: req.ip || '',
    });

    const updated = db
      .prepare(
        `SELECT a.*, m.name as merchant_name FROM merchant_onboarding_apps a
         JOIN merchants m ON m.id = a.merchant_id
         WHERE a.merchant_id = ?`
      )
      .get(merchantId) as Record<string, unknown>;
    res.json({ application: mapOnboardingRow(updated) });
  }
);
