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
import { getProviderAdapter } from '../adapters/index.ts';
import { writeAuditLog } from '../services/auditService.ts';
import { encryptVaultSecret, maskSecretValue } from '../services/vaultService.ts';
import { PROVIDER_ONBOARDING_STAGES } from '../../shared/types.ts';

export const providerMgmtRouter = Router();

function mapProfile(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    providerCode: String(r.provider_code),
    legalName: String(r.legal_name),
    brandName: String(r.brand_name),
    category: String(r.category),
    websiteUrl: String(r.website_url || ''),
    relationshipOwner: String(r.relationship_owner || ''),
    businessContact: String(r.business_contact || ''),
    technicalContact: String(r.technical_contact || ''),
    escalationContact: String(r.escalation_contact || ''),
    commercialModel: String(r.commercial_model || ''),
    pricingNotes: String(r.pricing_notes || ''),
    settlementCycleDays: Number(r.settlement_cycle_days || 2),
    supportedMethods: JSON.parse(String(r.supported_methods_json || '["upi","card"]')),
    supportedCurrencies: JSON.parse(String(r.supported_currencies_json || '["INR"]')),
    supportedTxnTypes: JSON.parse(String(r.supported_txn_types_json || '["payment","refund"]')),
    refundSupported: Number(r.refund_supported) === 1,
    webhookSupported: Number(r.webhook_supported) === 1,
    disputeSupported: Number(r.dispute_supported) === 1,
    sandboxAvailable: Number(r.sandbox_available) === 1,
    productionStatus: String(r.production_status),
    onboardingStage: String(r.onboarding_stage),
    contractStartDate: String(r.contract_start_date || ''),
    contractExpiryDate: String(r.contract_expiry_date || ''),
    credentialRefLabel: r.cred_label ? String(r.cred_label) : 'None provisioned',
    credentialMasked: r.cred_masked ? String(r.cred_masked) : 'Unprovisioned',
    credentialVersion: Number(r.cred_version || 0),
    lastTestedAt: r.last_tested_at ? String(r.last_tested_at) : null,
    updatedAt: String(r.updated_at),
  };
}

providerMgmtRouter.get(
  '/admin/providers',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('providers:read'),
  (_req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT p.*,
                cr.label as cred_label, cr.masked_preview as cred_masked, cr.version_number as cred_version
         FROM provider_onboarding_profiles p
         LEFT JOIN provider_credential_refs cr
           ON cr.provider_code = p.provider_code AND cr.is_active = 1
         ORDER BY p.brand_name ASC`
      )
      .all() as Array<Record<string, unknown>>;

    const stats = db
      .prepare(
        `SELECT provider_code,
                COUNT(*) as txn_count,
                SUM(CASE WHEN status IN ('captured','refunded','partially_refunded') THEN 1 ELSE 0 END) as success_count,
                SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as fail_count,
                COALESCE(SUM(CASE WHEN status != 'failed' THEN amount_minor ELSE 0 END), 0) as volume_minor
         FROM transactions
         GROUP BY provider_code`
      )
      .all() as Array<Record<string, unknown>>;

    const statMap: Record<string, Record<string, unknown>> = {};
    for (const s of stats) statMap[String(s.provider_code)] = s;

    res.json({
      providers: rows.map((r) => {
        const s = statMap[String(r.provider_code)];
        const count = Number(s?.txn_count ?? 0);
        const ok = Number(s?.success_count ?? 0);
        return {
          ...mapProfile(r),
          metrics: {
            txnCount: count,
            successCount: ok,
            failCount: Number(s?.fail_count ?? 0),
            successRate: count > 0 ? Number(((ok / count) * 100).toFixed(1)) : 0,
            volumeMinor: Number(s?.volume_minor ?? 0),
          },
        };
      }),
    });
  }
);

const createProviderSchema = z.object({
  code: z.string().trim().min(2).max(32).regex(/^[a-z0-9_]+$/),
  legalName: z.string().trim().min(2).max(160),
  brandName: z.string().trim().min(2).max(80),
  category: z.string().trim().min(2).max(80),
  websiteUrl: z.string().trim().max(240).optional().default(''),
  businessContact: z.string().trim().max(160).optional().default(''),
  technicalContact: z.string().trim().max(160).optional().default(''),
  commercialModel: z.string().trim().max(160).optional().default('Reseller / Orchestration Partner (Proposed)'),
  settlementCycleDays: z.number().int().min(0).max(30).default(2),
  baseFeeBps: z.number().int().min(0).max(2000).default(180),
});

providerMgmtRouter.post(
  '/admin/providers',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('providers:write'),
  (req: AuthenticatedRequest, res) => {
    const parsed = createProviderSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid provider details. Code must be lowercase alphanumeric.' });
      return;
    }

    const db = getDb();
    const d = parsed.data;
    const exists = db.prepare('SELECT id FROM payment_providers WHERE code = ?').get(d.code);
    if (exists) {
      res.status(409).json({ error: `Provider code "${d.code}" already exists.` });
      return;
    }

    const now = new Date().toISOString();
    db.exec('BEGIN;');
    try {
      db.prepare(
        `INSERT INTO payment_providers (id, code, display_name, category, adapter_status, supported_methods_json, supported_currencies_json, base_fee_bps, description)
         VALUES (?, ?, ?, ?, 'sandbox_adapter_demo', '["upi","card","netbanking","wallet"]', '["INR"]', ?, ?)`
      ).run(`prov_${d.code}`, d.code, d.brandName, d.category, d.baseFeeBps, `Admin-configured sandbox provider record for ${d.legalName}`);

      db.prepare(
        `INSERT INTO provider_onboarding_profiles
          (id, provider_code, legal_name, brand_name, category, website_url, relationship_owner, business_contact, technical_contact, commercial_model, settlement_cycle_days, production_status, onboarding_stage, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'not_integrated', 'Provider identified', ?)`
      ).run(
        `pop_${crypto.randomBytes(6).toString('hex')}`,
        d.code,
        d.legalName,
        d.brandName,
        d.category,
        d.websiteUrl,
        req.user!.email,
        d.businessContact,
        d.technicalContact,
        d.commercialModel,
        d.settlementCycleDays,
        now
      );

      // Add inactive sandbox configuration template for existing merchants
      const merchants = db.prepare('SELECT id FROM merchants').all() as Array<{ id: string }>;
      for (const m of merchants) {
        db.prepare(
          `INSERT OR IGNORE INTO provider_configurations
            (id, merchant_id, provider_code, display_label, priority_rank, is_enabled, health_status, sandbox_mode, fee_bps, avg_latency_ms, simulated_success_rate, updated_at)
           VALUES (?, ?, ?, ?, 10, 0, 'operational', 1, ?, 220, 97.5, ?)`
        ).run(`pcfg_${m.id}_${d.code}`, m.id, d.code, `${d.brandName} Sandbox Adapter`, d.baseFeeBps, now);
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
      action: 'provider.created',
      entityType: 'payment_provider',
      entityId: d.code,
      details: { legalName: d.legalName, brandName: d.brandName },
      ipAddress: req.ip || '',
    });

    res.status(201).json({ code: d.code, brandName: d.brandName });
  }
);

providerMgmtRouter.patch(
  '/admin/providers/:code',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('providers:write'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      onboardingStage: z.enum(PROVIDER_ONBOARDING_STAGES).optional(),
      productionStatus: z
        .enum(['not_integrated', 'sandbox_testing', 'uat', 'production_ready', 'suspended'])
        .optional(),
      settlementCycleDays: z.number().int().min(0).max(30).optional(),
      commercialModel: z.string().trim().max(200).optional(),
      pricingNotes: z.string().trim().max(400).optional(),
      businessContact: z.string().trim().max(160).optional(),
      technicalContact: z.string().trim().max(160).optional(),
      escalationContact: z.string().trim().max(160).optional(),
      contractStartDate: z.string().trim().max(30).optional(),
      contractExpiryDate: z.string().trim().max(30).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid provider update fields.' });
      return;
    }

    const db = getDb();
    const cur = db
      .prepare('SELECT * FROM provider_onboarding_profiles WHERE provider_code = ?')
      .get(req.params.code) as Record<string, unknown> | undefined;
    if (!cur) {
      res.status(404).json({ error: 'Provider profile not found.' });
      return;
    }

    const d = parsed.data;
    const now = new Date().toISOString();
    db.prepare(
      `UPDATE provider_onboarding_profiles
       SET onboarding_stage = ?, production_status = ?, settlement_cycle_days = ?,
           commercial_model = ?, pricing_notes = ?, business_contact = ?, technical_contact = ?,
           escalation_contact = ?, contract_start_date = ?, contract_expiry_date = ?, updated_at = ?
       WHERE provider_code = ?`
    ).run(
      d.onboardingStage ?? String(cur.onboarding_stage),
      d.productionStatus ?? String(cur.production_status),
      d.settlementCycleDays ?? Number(cur.settlement_cycle_days),
      d.commercialModel ?? String(cur.commercial_model),
      d.pricingNotes ?? String(cur.pricing_notes),
      d.businessContact ?? String(cur.business_contact),
      d.technicalContact ?? String(cur.technical_contact),
      d.escalationContact ?? String(cur.escalation_contact),
      d.contractStartDate ?? String(cur.contract_start_date),
      d.contractExpiryDate ?? String(cur.contract_expiry_date),
      now,
      String(req.params.code)
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      action: 'provider.profile_updated',
      entityType: 'payment_provider',
      entityId: String(req.params.code),
      details: d,
      ipAddress: req.ip || '',
    });

    res.json({ ok: true });
  }
);

// STRICT RBAC: Only roles with secrets:manage (Super Admin / Tech Admin) can provision or rotate provider secrets!
providerMgmtRouter.post(
  '/admin/providers/:code/credentials',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('secrets:manage'),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      label: z.string().trim().min(3).max(120),
      sandboxSecretPlaceholder: z.string().trim().min(8).max(200),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide credential label and sandbox placeholder string (min 8 chars).' });
      return;
    }

    const db = getDb();
    const code = String(req.params.code);
    const prov = db.prepare('SELECT code FROM payment_providers WHERE code = ?').get(code);
    if (!prov) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }

    const maxVerRow = db
      .prepare('SELECT COALESCE(MAX(version_number), 0) as mv FROM provider_credential_refs WHERE provider_code = ?')
      .get(code) as { mv: number };

    const encrypted = encryptVaultSecret(parsed.data.sandboxSecretPlaceholder);
    const masked = maskSecretValue(parsed.data.sandboxSecretPlaceholder);
    const now = new Date().toISOString();
    const credId = `cred_${crypto.randomBytes(6).toString('hex')}`;

    db.exec('BEGIN;');
    try {
      db.prepare('UPDATE provider_credential_refs SET is_active = 0 WHERE provider_code = ?').run(code);
      db.prepare(
        `INSERT INTO provider_credential_refs
          (id, provider_code, environment, label, encrypted_blob, masked_preview, version_number, is_active, created_by_email, created_at)
         VALUES (?, ?, 'sandbox', ?, ?, ?, ?, 1, ?, ?)`
      ).run(credId, code, parsed.data.label, encrypted, masked, maxVerRow.mv + 1, req.user!.email, now);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      action: 'provider.credentials_rotated',
      entityType: 'provider_credential',
      entityId: credId,
      details: { providerCode: code, version: maxVerRow.mv + 1, maskedPreview: masked },
      ipAddress: req.ip || '',
    });

    res.status(201).json({
      id: credId,
      maskedPreview: masked,
      versionNumber: maxVerRow.mv + 1,
    });
  }
);

providerMgmtRouter.post(
  '/admin/providers/:code/test-sandbox',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('providers:write'),
  (req: AuthenticatedRequest, res) => {
    const code = String(req.params.code);
    const db = getDb();
    const exists = db.prepare('SELECT code FROM payment_providers WHERE code = ?').get(code);
    if (!exists) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }

    const adapter = getProviderAdapter(code);
    const testResult = adapter.authorizeSandboxPayment({
      paymentIntentId: `pi_provtest_${Date.now()}`,
      amountMinor: 10000,
      currency: 'INR',
      paymentMethod: adapter.supportedMethods[0] || 'card',
      customerRef: 'prov_health_probe',
      orderRef: `PROBE-${code.toUpperCase()}`,
      providerHealth: 'operational',
      simulateOutcome: 'succeed',
    });

    const now = new Date().toISOString();
    db.prepare('UPDATE provider_onboarding_profiles SET last_tested_at = ?, updated_at = ? WHERE provider_code = ?').run(
      now,
      now,
      code
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      action: 'provider.sandbox_tested',
      entityType: 'payment_provider',
      entityId: code,
      details: { latencyMs: testResult.latencyMs, ref: testResult.providerRef },
      ipAddress: req.ip || '',
    });

    res.json({
      ok: testResult.succeeded,
      providerCode: code,
      latencyMs: testResult.latencyMs,
      providerRef: testResult.providerRef,
      testedAt: now,
    });
  }
);

// Merchant-Provider Mappings (Internal Admin)
providerMgmtRouter.get(
  '/admin/merchant-mappings',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('providers:read'),
  (req, res) => {
    const db = getDb();
    const merchantId = typeof req.query.merchantId === 'string' ? req.query.merchantId.trim() : '';
    const whereSql = merchantId && merchantId !== 'all' ? 'WHERE mp.merchant_id = ?' : '';
    const rows = (merchantId && merchantId !== 'all'
      ? db
          .prepare(
            `SELECT mp.*, m.name as merchant_name, pp.display_name as provider_name
             FROM merchant_provider_mappings mp
             JOIN merchants m ON m.id = mp.merchant_id
             JOIN payment_providers pp ON pp.code = mp.provider_code
             ${whereSql}
             ORDER BY m.name ASC, pp.display_name ASC`
          )
          .all(merchantId)
      : db
          .prepare(
            `SELECT mp.*, m.name as merchant_name, pp.display_name as provider_name
             FROM merchant_provider_mappings mp
             JOIN merchants m ON m.id = mp.merchant_id
             JOIN payment_providers pp ON pp.code = mp.provider_code
             ORDER BY m.name ASC, pp.display_name ASC`
          )
          .all()) as Array<Record<string, unknown>>;

    res.json({
      mappings: rows.map((r) => ({
        id: r.id,
        merchantId: r.merchant_id,
        merchantName: r.merchant_name,
        providerCode: r.provider_code,
        providerName: r.provider_name,
        providerMerchantRef: r.provider_merchant_ref,
        midRef: r.mid_ref,
        tidRef: r.tid_ref,
        methodMatrix: JSON.parse(String(r.method_matrix_json || '{}')),
        commercialAgreementRef: r.commercial_agreement_ref,
        settlementCycleOverrideDays: r.settlement_cycle_override_days,
        integrationStatus: r.integration_status,
        sandboxStatus: r.sandbox_status,
        productionStatus: r.production_status,
        activationChecklist: JSON.parse(String(r.activation_checklist_json || '{}')),
        activatedAt: r.activated_at,
        lastTestedAt: r.last_tested_at,
        updatedAt: r.updated_at,
      })),
    });
  }
);

const mappingUpsertSchema = z.object({
  merchantId: z.string().trim().min(3),
  providerCode: z.string().trim().min(2),
  providerMerchantRef: z.string().trim().max(80).default(''),
  midRef: z.string().trim().max(80).default(''),
  tidRef: z.string().trim().max(80).default(''),
  methodMatrix: z.record(z.string(), z.enum(['enabled', 'pending', 'unsupported'])).optional(),
  integrationStatus: z.enum(['draft', 'sandbox_configured', 'uat_passed', 'active', 'suspended']).default('sandbox_configured'),
  sandboxStatus: z.enum(['pending', 'active', 'failed']).default('active'),
  productionStatus: z.enum(['not_requested', 'pending_approval', 'approved', 'suspended']).default('not_requested'),
  activationChecklist: z.record(z.string(), z.boolean()).optional(),
});

providerMgmtRouter.post(
  '/admin/merchant-mappings',
  requireAuth,
  requirePlatformAdmin,
  requirePermission('providers:write'),
  (req: AuthenticatedRequest, res) => {
    const parsed = mappingUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid merchant-provider mapping payload.' });
      return;
    }

    const db = getDb();
    const d = parsed.data;
    const now = new Date().toISOString();
    const id = `map_${d.merchantId}_${d.providerCode}`;
    const defaultMatrix = JSON.stringify(
      d.methodMatrix ?? { upi: 'enabled', card: 'enabled', netbanking: 'pending', wallet: 'enabled', emi: 'pending', debit_emi: 'unsupported', pay_later: 'unsupported' }
    );
    const defaultCheck = JSON.stringify(
      d.activationChecklist ?? { midProvisioned: true, sandboxKeysConfigured: true, webhookVerified: false, uatPassed: false, commercialsLinked: true }
    );

    db.prepare(
      `INSERT INTO merchant_provider_mappings
        (id, merchant_id, provider_code, provider_merchant_ref, mid_ref, tid_ref, method_matrix_json, integration_status, sandbox_status, production_status, activation_checklist_json, activated_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(merchant_id, provider_code) DO UPDATE SET
         provider_merchant_ref = excluded.provider_merchant_ref,
         mid_ref = excluded.mid_ref,
         tid_ref = excluded.tid_ref,
         method_matrix_json = excluded.method_matrix_json,
         integration_status = excluded.integration_status,
         sandbox_status = excluded.sandbox_status,
         production_status = excluded.production_status,
         activation_checklist_json = excluded.activation_checklist_json,
         updated_at = excluded.updated_at`
    ).run(
      id,
      d.merchantId,
      d.providerCode,
      d.providerMerchantRef,
      d.midRef,
      d.tidRef,
      defaultMatrix,
      d.integrationStatus,
      d.sandboxStatus,
      d.productionStatus,
      defaultCheck,
      d.integrationStatus === 'active' ? now : null,
      now
    );

    // Ensure merchant's provider_configurations row is also enabled if mapping is active/sandbox_configured
    db.prepare(
      `INSERT OR IGNORE INTO provider_configurations
        (id, merchant_id, provider_code, display_label, priority_rank, is_enabled, health_status, sandbox_mode, fee_bps, updated_at)
       VALUES (?, ?, ?, ?, 6, 1, 'operational', 1, 180, ?)`
    ).run(`pcfg_${d.merchantId}_${d.providerCode}`, d.merchantId, d.providerCode, `${d.providerCode.toUpperCase()} Sandbox Adapter`, now);

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId: d.merchantId,
      action: 'merchant_mapping.upserted',
      entityType: 'merchant_provider_mapping',
      entityId: id,
      details: { providerCode: d.providerCode, integrationStatus: d.integrationStatus },
      ipAddress: req.ip || '',
    });

    res.status(201).json({ id, ok: true });
  }
);

// Merchant Portal view of its own provider mappings (sanitized — no confidential internal commercials)
providerMgmtRouter.get(
  '/merchant/mappings',
  requireAuth,
  requirePermission('merchant:read'),
  (req: AuthenticatedRequest, res) => {
    const reqMerId = typeof req.query.merchantId === 'string' ? req.query.merchantId.trim() : undefined;
    const merchantId = resolveScopedMerchantId(req, res, reqMerId);
    if (!merchantId) return;

    const db = getDb();
    const rows = db
      .prepare(
        `SELECT mp.id, mp.merchant_id, mp.provider_code, pp.display_name as provider_name,
                mp.provider_merchant_ref, mp.mid_ref, mp.method_matrix_json,
                mp.integration_status, mp.sandbox_status, mp.production_status,
                mp.activation_checklist_json, mp.activated_at, mp.last_tested_at
         FROM merchant_provider_mappings mp
         JOIN payment_providers pp ON pp.code = mp.provider_code
         WHERE mp.merchant_id = ?
         ORDER BY pp.display_name ASC`
      )
      .all(merchantId) as Array<Record<string, unknown>>;

    res.json({
      mappings: rows.map((r) => ({
        id: r.id,
        merchantId: r.merchant_id,
        providerCode: r.provider_code,
        providerName: r.provider_name,
        providerMerchantRef: r.provider_merchant_ref,
        midRef: r.mid_ref,
        methodMatrix: JSON.parse(String(r.method_matrix_json || '{}')),
        integrationStatus: r.integration_status,
        sandboxStatus: r.sandbox_status,
        productionStatus: r.production_status,
        activationChecklist: JSON.parse(String(r.activation_checklist_json || '{}')),
        activatedAt: r.activated_at,
        lastTestedAt: r.last_tested_at,
      })),
    });
  }
);
