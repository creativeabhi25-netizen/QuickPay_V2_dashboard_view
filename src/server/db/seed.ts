import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 3600_000).toISOString();
}

function daysAgo(d: number): string {
  return new Date(Date.now() - d * 86400_000).toISOString();
}

function daysFromNow(d: number): string {
  return new Date(Date.now() + d * 86400_000).toISOString();
}

export function generateSecretHex(bytes = 24): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function provisionDefaultProvidersForMerchant(
  db: DatabaseSync,
  merchantId: string,
  now = new Date().toISOString()
): void {
  const insertCfg = db.prepare(`
    INSERT OR IGNORE INTO provider_configurations
      (id, merchant_id, provider_code, display_label, priority_rank, is_enabled, health_status, sandbox_mode, fee_bps, avg_latency_ms, simulated_success_rate, config_meta_json, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
  `);

  const defaults: Array<[string, string, number, number, string, number, number, number]> = [
    ['razorpay', 'Razorpay Sandbox Adapter', 1, 1, 'operational', 185, 210, 98.4],
    ['payu', 'PayU Sandbox Adapter', 2, 1, 'operational', 175, 245, 97.9],
    ['cashfree', 'Cashfree Sandbox Adapter', 3, 1, 'operational', 165, 195, 98.1],
    ['paytm', 'Paytm Sandbox Adapter', 4, 1, 'operational', 170, 205, 98.0],
    ['stripe', 'Stripe Sandbox Adapter', 5, 1, 'operational', 235, 180, 99.1],
  ];

  for (const [code, label, rank, enabled, health, feeBps, latency, rate] of defaults) {
    insertCfg.run(
      `pcfg_${merchantId}_${code}`,
      merchantId,
      code,
      label,
      rank,
      enabled,
      health,
      feeBps,
      latency,
      rate,
      JSON.stringify({ mode: 'sandbox_simulation', note: 'Adapter demonstration only' }),
      now
    );
  }

  const insertRule = db.prepare(`
    INSERT OR IGNORE INTO routing_rules
      (id, merchant_id, name, priority_order, is_active, payment_methods_json, min_amount_minor, max_amount_minor, target_provider_code, fallback_provider_code, preference_mode, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertRule.run(
    `rule_${merchantId}_upi`,
    merchantId,
    'UPI Low-Cost Primary Route',
    1,
    JSON.stringify(['upi']),
    100,
    10000000,
    'cashfree',
    'razorpay',
    'cost',
    'Routes eligible sandbox UPI payments to lowest-fee operational adapter with Razorpay fallback.',
    now,
    now
  );

  insertRule.run(
    `rule_${merchantId}_cards_high`,
    merchantId,
    'High-Value Card & Netbanking Route',
    2,
    JSON.stringify(['card', 'netbanking']),
    50000,
    50000000,
    'razorpay',
    'payu',
    'performance',
    'Routes mid-to-high ticket card and netbanking transactions to highest-reliability sandbox adapter.',
    now,
    now
  );

  insertRule.run(
    `rule_${merchantId}_intl_card`,
    merchantId,
    'Global Card Fallback Rule',
    3,
    JSON.stringify(['card', 'wallet']),
    100,
    50000000,
    'stripe',
    'razorpay',
    'priority',
    'Default deterministic priority route for sandbox card and wallet transactions.',
    now,
    now
  );
}

export function seedMerchantSampleTransactions(
  db: DatabaseSync,
  merchantId: string,
  actorUserId: string | null,
  merchantLabel: string
): void {
  const existingCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM transactions WHERE merchant_id = ?').get(merchantId) as {
      cnt: number;
    }
  ).cnt;
  if (existingCount > 0) return;

  const sampleTxns = [
    { idx: 1, method: 'upi', provider: 'cashfree', amount: 249900, status: 'captured', feeBps: 165, hours: 2, order: 'ORD-8841', cust: 'cust_anita_01', reason: 'Matched rule "UPI Low-Cost Primary Route" (cost mode: 165 bps)', failCat: null, errCode: null },
    { idx: 2, method: 'card', provider: 'razorpay', amount: 1450000, status: 'captured', feeBps: 185, hours: 5, order: 'ORD-8842', cust: 'cust_arjun_02', reason: 'Matched rule "High-Value Card & Netbanking Route" (performance mode)', failCat: null, errCode: null },
    { idx: 3, method: 'netbanking', provider: 'payu', amount: 890000, status: 'captured', feeBps: 175, hours: 8, order: 'ORD-8843', cust: 'cust_meera_03', reason: 'Fallback from Razorpay degraded simulation to PayU Sandbox Adapter', failCat: null, errCode: null },
    { idx: 4, method: 'upi', provider: 'cashfree', amount: 129900, status: 'failed', feeBps: 165, hours: 11, order: 'ORD-8844', cust: 'cust_kabir_04', reason: 'Matched rule "UPI Low-Cost Primary Route"; simulated bank timeout', failCat: 'Provider timeout', errCode: 'GATEWAY_TIMEOUT' },
    { idx: 5, method: 'card', provider: 'stripe', amount: 4250000, status: 'captured', feeBps: 235, hours: 18, order: 'ORD-8845', cust: 'cust_neha_05', reason: 'Matched rule "Global Card Fallback Rule" (priority rank 5)', failCat: null, errCode: null },
    { idx: 6, method: 'wallet', provider: 'payu', amount: 74900, status: 'refunded', feeBps: 175, hours: 26, order: 'ORD-8846', cust: 'cust_vikas_06', reason: 'Default priority selection -> PayU Sandbox Adapter', failCat: null, errCode: null },
    { idx: 7, method: 'upi', provider: 'paytm', amount: 319900, status: 'captured', feeBps: 170, hours: 34, order: 'ORD-8847', cust: 'cust_sonal_07', reason: 'Matched Paytm UPI Sandbox Adapter fallback path', failCat: null, errCode: null },
    { idx: 8, method: 'card', provider: 'razorpay', amount: 980000, status: 'captured', feeBps: 185, hours: 48, order: 'ORD-8848', cust: 'cust_dev_08', reason: 'Matched rule "High-Value Card & Netbanking Route"', failCat: null, errCode: null },
    { idx: 9, method: 'upi', provider: 'cashfree', amount: 189900, status: 'captured', feeBps: 165, hours: 62, order: 'ORD-8849', cust: 'cust_isha_09', reason: 'Matched rule "UPI Low-Cost Primary Route"', failCat: null, errCode: null },
    { idx: 10, method: 'netbanking', provider: 'payu', amount: 2150000, status: 'captured', feeBps: 175, hours: 78, order: 'ORD-8850', cust: 'cust_ravi_10', reason: 'Matched rule "High-Value Card & Netbanking Route" fallback -> PayU', failCat: null, errCode: null },
    { idx: 11, method: 'card', provider: 'stripe', amount: 640000, status: 'failed', feeBps: 235, hours: 94, order: 'ORD-8851', cust: 'cust_tara_11', reason: 'Matched rule "Global Card Fallback Rule"; simulated issuer decline', failCat: 'Do not honour', errCode: 'ISSUER_DO_NOT_HONOUR' },
    { idx: 12, method: 'upi', provider: 'cashfree', amount: 359900, status: 'captured', feeBps: 165, hours: 115, order: 'ORD-8852', cust: 'cust_om_12', reason: 'Matched rule "UPI Low-Cost Primary Route"', failCat: null, errCode: null },
  ];

  const insertIntent = db.prepare(`
    INSERT INTO payment_intents
      (id, merchant_id, idempotency_key, amount_minor, currency, payment_method, customer_ref, customer_email, order_ref, description, status, selected_provider_code, routing_reason_json, metadata_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertAttempt = db.prepare(`
    INSERT INTO payment_attempts
      (id, payment_intent_id, merchant_id, attempt_number, provider_code, status, provider_ref, latency_ms, routing_decision, error_code, error_message, request_payload_json, response_payload_json, created_at)
    VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertTxn = db.prepare(`
    INSERT INTO transactions
      (id, payment_intent_id, merchant_id, provider_code, payment_method, amount_minor, currency, fee_minor, net_amount_minor, status, provider_txn_id, customer_ref, order_ref, routing_explanation, failure_category, provider_response_code, provider_response_desc, is_demo_data, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);

  for (const t of sampleTxns) {
    const ts = hoursAgo(t.hours);
    const intentId = `pi_${merchantId}_${t.idx}`;
    const txnId = `txn_${merchantId}_${t.idx}`;
    const feeMinor = Math.round((t.amount * t.feeBps) / 10000);
    const netMinor = t.amount - feeMinor;
    const intentStatus =
      t.status === 'captured' ? 'succeeded' : t.status === 'refunded' ? 'refunded' : 'failed';

    insertIntent.run(
      intentId,
      merchantId,
      `idem_demo_${merchantId}_${t.idx}`,
      t.amount,
      t.method,
      t.cust,
      `${t.cust}@sandbox.example`,
      t.order,
      `Sandbox demo payment for ${merchantLabel}`,
      intentStatus,
      t.provider,
      JSON.stringify({ summary: t.reason, demo: true }),
      JSON.stringify({ demo: true }),
      ts,
      ts
    );

    insertAttempt.run(
      `att_${merchantId}_${t.idx}`,
      intentId,
      merchantId,
      t.provider,
      t.status === 'failed' ? 'failed' : 'succeeded',
      `${t.provider}_sbx_${10000 + t.idx}`,
      180 + t.idx * 11,
      t.reason,
      t.errCode,
      t.failCat ? `Simulated sandbox failure: ${t.failCat}` : null,
      JSON.stringify({ amountMinor: t.amount, method: t.method }),
      JSON.stringify({ simulated: true }),
      ts
    );

    insertTxn.run(
      txnId,
      intentId,
      merchantId,
      t.provider,
      t.method,
      t.amount,
      feeMinor,
      netMinor,
      t.status,
      `${t.provider}_txn_${9000 + t.idx}`,
      t.cust,
      t.order,
      t.reason,
      t.failCat,
      t.errCode ?? '00_APPROVED',
      t.failCat ? `Sandbox declined (${t.failCat})` : 'Sandbox authorized & captured',
      ts,
      ts
    );
  }

  // Refund record for txn #6
  const refundTs = hoursAgo(20);
  db.prepare(`
    INSERT OR IGNORE INTO refunds
      (id, transaction_id, merchant_id, provider_code, amount_minor, currency, reason, status, approval_status, provider_refund_id, initiated_by_user_id, created_at, updated_at, completed_at)
    VALUES (?, ?, ?, 'payu', 74900, 'INR', 'Customer requested order cancellation (Sandbox Demo)', 'succeeded', 'approved', ?, ?, ?, ?, ?)
  `).run(
    `ref_${merchantId}_1`,
    `txn_${merchantId}_6`,
    merchantId,
    `payu_rfnd_${merchantId}_1`,
    actorUserId,
    refundTs,
    refundTs,
    refundTs
  );

  // Settlements
  const stl1Id = `stl_${merchantId}_1`;
  const stl2Id = `stl_${merchantId}_2`;
  const d1 = daysAgo(1).slice(0, 10);
  const d0 = new Date().toISOString().slice(0, 10);
  db.prepare(`
    INSERT OR IGNORE INTO settlements
      (id, merchant_id, provider_code, settlement_ref, gross_amount_minor, fee_minor, tax_on_fee_minor, refund_deduction_minor, chargeback_deduction_minor, net_amount_minor, currency, txn_count, status, settlement_date, expected_settlement_date, actual_settlement_date, utr_ref, created_at)
    VALUES
      (?, ?, 'cashfree', ?, 799700, 13195, 2375, 0, 0, 784130, 'INR', 3, 'settled', ?, ?, ?, ?, ?),
      (?, ?, 'razorpay', ?, 2749900, 50873, 9157, 0, 0, 2689870, 'INR', 3, 'processing', ?, ?, NULL, ?, ?)
  `).run(
    stl1Id,
    merchantId,
    `STL-CF-${merchantId.slice(-4).toUpperCase()}-01`,
    d1,
    d1,
    d1,
    `SBXUTR${merchantId.slice(-4).toUpperCase()}01`,
    daysAgo(1),
    stl2Id,
    merchantId,
    `STL-RZP-${merchantId.slice(-4).toUpperCase()}-02`,
    d0,
    d0,
    `PENDING-SBX-${merchantId.slice(-4).toUpperCase()}`,
    hoursAgo(4)
  );

  // Reconciliation records
  db.prepare(`
    INSERT OR IGNORE INTO reconciliation_records
      (id, merchant_id, transaction_id, settlement_id, provider_code, expected_amount_minor, settled_amount_minor, variance_minor, match_status, notes, reconciled_at)
    VALUES
      (?, ?, ?, ?, 'cashfree', 245777, 245777, 0, 'matched', 'Exact sandbox settlement match', ?),
      (?, ?, ?, ?, 'razorpay', 1423175, 1423175, 0, 'pending', 'Awaiting scheduled batch settlement', ?),
      (?, ?, ?, NULL, 'payu', 874425, 871925, 2500, 'variance', 'Simulated 25.00 INR fee rounding variance for demonstration', ?)
  `).run(
    `rec_${merchantId}_1`,
    merchantId,
    `txn_${merchantId}_1`,
    stl1Id,
    hoursAgo(2),
    `rec_${merchantId}_2`,
    merchantId,
    `txn_${merchantId}_2`,
    stl2Id,
    hoursAgo(3),
    `rec_${merchantId}_3`,
    merchantId,
    `txn_${merchantId}_3`,
    hoursAgo(6)
  );

  // Webhook event logs
  db.prepare(`
    INSERT OR IGNORE INTO webhook_events
      (id, merchant_id, event_type, source, provider_code, target_url, payload_json, signature_header, delivery_status, http_status, attempt_count, created_at, delivered_at)
    VALUES
      (?, ?, 'payment.captured', 'platform_outbound', 'cashfree', 'https://merchant-sandbox.example/webhooks/quickpay', ?, 't=1795900000,v1=demo_hmac_sha256_signature', 'delivered', 200, 1, ?, ?),
      (?, ?, 'refund.succeeded', 'provider_inbound', 'payu', '/api/webhooks/inbound/payu', ?, 't=1795890000,v1=demo_provider_signature', 'verified', 200, 1, ?, ?)
  `).run(
    `wh_${merchantId}_1`,
    merchantId,
    JSON.stringify({ event: 'payment.captured', transactionId: `txn_${merchantId}_1`, amountMinor: 249900, demo: true }),
    hoursAgo(2),
    hoursAgo(2),
    `wh_${merchantId}_2`,
    merchantId,
    JSON.stringify({ event: 'refund.succeeded', refundId: `ref_${merchantId}_1`, amountMinor: 74900, demo: true }),
    hoursAgo(20),
    hoursAgo(20)
  );
}

export function seedDatabase(db: DatabaseSync): void {
  const now = new Date().toISOString();

  // 1. All 12 Platform Roles + legacy ops_admin + All 6 Merchant Roles
  const roles: Array<[string, string, string, string, string]> = [
    ['role_super_admin', 'super_admin', 'Super Administrator', 'platform', 'Full platform administration, user management, and policy governance'],
    ['role_founder', 'founder', 'Founder', 'platform', 'Executive oversight across business metrics, commercials, onboarding, and provider partnerships'],
    ['role_business_head', 'business_head', 'Business Head', 'platform', 'Sales, commercial approvals, provider partnerships, and growth leadership'],
    ['role_sales_manager', 'sales_manager', 'Sales Manager', 'platform', 'Merchant CRM pipeline, lead assignment, targets, and follow-ups (no secret access)'],
    ['role_relationship_manager', 'relationship_manager', 'Relationship Manager', 'platform', 'Merchant account ownership and onboarding coordination (no secret access)'],
    ['role_merchant_onboarding', 'merchant_onboarding', 'Merchant Onboarding', 'platform', 'Onboarding dossier assembly, document review, and merchant readiness'],
    ['role_kyc_reviewer', 'kyc_reviewer', 'KYC Reviewer', 'platform', 'Due diligence, risk classification, and separation-of-duties KYC approval'],
    ['role_payment_ops', 'payment_ops', 'Payment Operations', 'platform', 'Live monitoring, alert resolution, routing rules, refunds, and exception operations'],
    ['role_finance', 'finance', 'Finance', 'platform', 'Settlements, reconciliation, disputes, commercial plans, and revenue ledger (no routing changes)'],
    ['role_tech_admin', 'tech_admin', 'Technical Administrator', 'platform', 'Provider adapters, encrypted credential vault, webhooks, and routing infrastructure'],
    ['role_customer_support', 'customer_support', 'Customer Support', 'platform', 'Transaction lookup, dispute tracking, notifications, and merchant support tickets'],
    ['role_auditor', 'auditor', 'Read-only Auditor', 'platform', 'Independent read-only audit access across logs, financial ledgers, KYC, and compliance'],
    ['role_ops_admin', 'ops_admin', 'Operations Administrator', 'platform', 'Platform monitoring, merchant onboarding review, and provider configuration'],
    ['role_merchant_owner', 'merchant_owner', 'Merchant Owner', 'merchant', 'Ultimate owner authority across merchant account, team, KYC, and financials'],
    ['role_merchant_admin', 'merchant_admin', 'Merchant Administrator', 'merchant', 'Full control over merchant payments, routing, team, onboarding, and developer settings'],
    ['role_finance_manager', 'finance_manager', 'Finance Manager', 'merchant', 'Access to settlements, reconciliation, refunds, disputes, and financial reports'],
    ['role_ops_user', 'ops_user', 'Operations User', 'merchant', 'Operational monitoring, test payments, disputes, and document submissions'],
    ['role_developer', 'developer', 'Developer', 'merchant', 'Access to sandbox API keys, webhooks, payment testing, and technical logs'],
    ['role_merchant_analyst', 'merchant_analyst', 'Read-only Analyst', 'merchant', 'Read-only access to transactions, reconciliation, settlements, and analytics reports'],
  ];

  const insertRole = db.prepare(
    'INSERT OR IGNORE INTO roles (id, code, name, scope, description) VALUES (?, ?, ?, ?, ?)'
  );
  for (const r of roles) insertRole.run(...r);

  const permissions: Array<[string, string, string]> = [
    ['perm_platform_admin', 'platform:admin', 'Access QUICKPAY Internal Business Console'],
    ['perm_crm_read', 'crm:read', 'View merchant CRM pipeline and sales targets'],
    ['perm_crm_write', 'crm:write', 'Create/update merchant CRM leads, activities, and bulk CSV imports'],
    ['perm_onboarding_read', 'onboarding:read', 'View merchant onboarding dossiers and document status'],
    ['perm_onboarding_write', 'onboarding:write', 'Review onboarding steps, verification remarks, and activation checklists'],
    ['perm_kyc_review', 'kyc:review', 'Review KYC risk checks and document verification'],
    ['perm_kyc_approve', 'kyc:approve', 'Approve or reject merchant KYC & go-live readiness (maker-checker enforced)'],
    ['perm_providers_read', 'providers:read', 'View payment provider profiles, stages, and merchant mappings'],
    ['perm_providers_write', 'providers:write', 'Create/update provider profiles, stages, and merchant-provider mappings'],
    ['perm_secrets_manage', 'secrets:manage', 'Provision and rotate encrypted provider sandbox credential references'],
    ['perm_ops_read', 'ops:read', 'View operations command center, failure analytics, and alerts'],
    ['perm_ops_write', 'ops:write', 'Configure alert thresholds, acknowledge/resolve alerts, and assign exceptions'],
    ['perm_finance_read', 'finance:read', 'View settlements, reconciliation, disputes, and revenue reports'],
    ['perm_finance_write', 'finance:write', 'Manage reconciliation imports, exceptions, settlements, and dispute outcomes'],
    ['perm_commercials_read', 'commercials:read', 'View confidential merchant-provider pricing & margin plans'],
    ['perm_commercials_write', 'commercials:write', 'Create, version, and approve commercial pricing plans'],
    ['perm_audit_read', 'audit:read', 'View audit trails and compliance logs'],
    ['perm_users_manage', 'users:manage', 'Enable/disable platform or merchant users and assign roles'],
    ['perm_merchant_read', 'merchant:read', 'View merchant dashboard, transactions, and analytics'],
    ['perm_payments_write', 'payments:write', 'Create sandbox payments and trigger simulations'],
    ['perm_refunds_write', 'refunds:write', 'Initiate sandbox refunds'],
    ['perm_routing_write', 'routing:write', 'Create and modify routing rules and provider configs'],
    ['perm_developer_write', 'developer:write', 'Manage sandbox API keys and webhook endpoints'],
    ['perm_team_write', 'team:write', 'Manage merchant users and role assignments'],
    ['perm_profile_write', 'profile:write', 'Update merchant business profile and onboarding info'],
    ['perm_disputes_write', 'disputes:write', 'Respond to disputes and upload evidence'],
    ['perm_documents_write', 'documents:write', 'Upload and manage documents in vault'],
  ];

  const insertPerm = db.prepare(
    'INSERT OR IGNORE INTO permissions (id, code, description) VALUES (?, ?, ?)'
  );
  for (const p of permissions) insertPerm.run(...p);

  const allPermIds = permissions.map((p) => p[0]);
  const rolePermMap: Record<string, string[]> = {
    role_super_admin: allPermIds,
    role_founder: [
      'perm_platform_admin', 'perm_crm_read', 'perm_onboarding_read', 'perm_kyc_review', 'perm_kyc_approve',
      'perm_providers_read', 'perm_providers_write', 'perm_ops_read', 'perm_finance_read',
      'perm_commercials_read', 'perm_commercials_write', 'perm_audit_read', 'perm_merchant_read',
    ],
    role_business_head: [
      'perm_platform_admin', 'perm_crm_read', 'perm_crm_write', 'perm_onboarding_read',
      'perm_providers_read', 'perm_providers_write', 'perm_finance_read',
      'perm_commercials_read', 'perm_commercials_write', 'perm_audit_read', 'perm_merchant_read',
    ],
    role_sales_manager: [
      'perm_platform_admin', 'perm_crm_read', 'perm_crm_write', 'perm_onboarding_read',
      'perm_providers_read', 'perm_commercials_read', 'perm_merchant_read',
    ],
    role_relationship_manager: [
      'perm_platform_admin', 'perm_crm_read', 'perm_crm_write', 'perm_onboarding_read', 'perm_merchant_read',
    ],
    role_merchant_onboarding: [
      'perm_platform_admin', 'perm_crm_read', 'perm_onboarding_read', 'perm_onboarding_write',
      'perm_kyc_review', 'perm_providers_read', 'perm_providers_write', 'perm_documents_write', 'perm_merchant_read',
    ],
    role_kyc_reviewer: [
      'perm_platform_admin', 'perm_onboarding_read', 'perm_onboarding_write', 'perm_kyc_review',
      'perm_kyc_approve', 'perm_audit_read', 'perm_merchant_read',
    ],
    role_payment_ops: [
      'perm_platform_admin', 'perm_providers_read', 'perm_providers_write', 'perm_ops_read', 'perm_ops_write',
      'perm_finance_read', 'perm_finance_write', 'perm_routing_write', 'perm_payments_write',
      'perm_refunds_write', 'perm_audit_read', 'perm_merchant_read',
    ],
    role_finance: [
      'perm_platform_admin', 'perm_providers_read', 'perm_ops_read', 'perm_finance_read', 'perm_finance_write',
      'perm_commercials_read', 'perm_commercials_write', 'perm_refunds_write', 'perm_disputes_write',
      'perm_audit_read', 'perm_merchant_read',
    ],
    role_tech_admin: [
      'perm_platform_admin', 'perm_providers_read', 'perm_providers_write', 'perm_secrets_manage',
      'perm_ops_read', 'perm_ops_write', 'perm_routing_write', 'perm_developer_write',
      'perm_documents_write', 'perm_audit_read', 'perm_merchant_read',
    ],
    role_customer_support: [
      'perm_platform_admin', 'perm_onboarding_read', 'perm_ops_read', 'perm_finance_read',
      'perm_disputes_write', 'perm_merchant_read',
    ],
    role_auditor: [
      'perm_platform_admin', 'perm_crm_read', 'perm_onboarding_read', 'perm_providers_read',
      'perm_ops_read', 'perm_finance_read', 'perm_commercials_read', 'perm_audit_read', 'perm_merchant_read',
    ],
    role_ops_admin: [
      'perm_platform_admin', 'perm_crm_read', 'perm_crm_write', 'perm_onboarding_read', 'perm_onboarding_write',
      'perm_kyc_review', 'perm_kyc_approve', 'perm_providers_read', 'perm_providers_write',
      'perm_ops_read', 'perm_ops_write', 'perm_finance_read', 'perm_finance_write',
      'perm_routing_write', 'perm_audit_read', 'perm_merchant_read', 'perm_payments_write', 'perm_refunds_write',
    ],
    role_merchant_owner: [
      'perm_merchant_read', 'perm_payments_write', 'perm_refunds_write', 'perm_routing_write',
      'perm_developer_write', 'perm_team_write', 'perm_profile_write', 'perm_disputes_write', 'perm_documents_write',
    ],
    role_merchant_admin: [
      'perm_merchant_read', 'perm_payments_write', 'perm_refunds_write', 'perm_routing_write',
      'perm_developer_write', 'perm_team_write', 'perm_profile_write', 'perm_disputes_write', 'perm_documents_write',
    ],
    role_finance_manager: ['perm_merchant_read', 'perm_refunds_write', 'perm_disputes_write'],
    role_ops_user: ['perm_merchant_read', 'perm_payments_write', 'perm_disputes_write', 'perm_documents_write'],
    role_developer: ['perm_merchant_read', 'perm_payments_write', 'perm_developer_write'],
    role_merchant_analyst: ['perm_merchant_read'],
  };

  const insertRP = db.prepare(
    'INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)'
  );
  for (const [roleId, perms] of Object.entries(rolePermMap)) {
    for (const permId of perms) insertRP.run(roleId, permId);
  }

  // 2. Payment Providers (PayU, Razorpay, Cashfree, Paytm, Stripe — sandbox adapter demonstrations)
  const providers: Array<[string, string, string, string, string, string, string, number, string]> = [
    [
      'prov_razorpay', 'razorpay', 'Razorpay', 'Aggregator / Gateway', 'sandbox_adapter_demo',
      JSON.stringify(['upi', 'card', 'netbanking', 'wallet']), JSON.stringify(['INR', 'USD']), 185,
      'Sandbox adapter demonstration modeling domestic UPI, cards, netbanking, and wallet orchestration flows.',
    ],
    [
      'prov_payu', 'payu', 'PayU', 'Enterprise Gateway', 'sandbox_adapter_demo',
      JSON.stringify(['upi', 'card', 'netbanking', 'wallet']), JSON.stringify(['INR']), 175,
      'Sandbox adapter demonstration modeling high-volume enterprise gateway authorization and refund lifecycles.',
    ],
    [
      'prov_cashfree', 'cashfree', 'Cashfree', 'UPI & Payouts Gateway', 'sandbox_adapter_demo',
      JSON.stringify(['upi', 'card', 'netbanking', 'wallet']), JSON.stringify(['INR']), 165,
      'Sandbox adapter demonstration modeling low-cost UPI routing and fast reconciliation simulations.',
    ],
    [
      'prov_paytm', 'paytm', 'Paytm', 'UPI & Wallet Aggregator', 'sandbox_adapter_demo',
      JSON.stringify(['upi', 'card', 'netbanking', 'wallet']), JSON.stringify(['INR']), 170,
      'Sandbox adapter demonstration modeling Paytm UPI intent, wallet, and domestic card checkout flows.',
    ],
    [
      'prov_stripe', 'stripe', 'Stripe', 'Global Card & Digital Infrastructure', 'sandbox_adapter_demo',
      JSON.stringify(['card', 'wallet']), JSON.stringify(['USD', 'EUR', 'GBP', 'INR']), 235,
      'Sandbox adapter demonstration modeling international card acceptance and idempotent payment intents.',
    ],
  ];

  const insertProv = db.prepare(`
    INSERT OR IGNORE INTO payment_providers
      (id, code, display_name, category, adapter_status, supported_methods_json, supported_currencies_json, base_fee_bps, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const p of providers) insertProv.run(...p);

  // 3. Organisations & Merchants
  db.prepare(`
    INSERT OR IGNORE INTO organisations (id, name, slug, legal_name, industry, country, status, created_at)
    VALUES
      ('org_verve', 'Verve Retail Group', 'verve-retail', 'Verve Consumer Brands Pvt Ltd (Demo)', 'D2C & E-Commerce', 'IN', 'active', ?),
      ('org_meridian', 'Meridian Financial', 'meridian-fin', 'Meridian FinServe NBFC Ltd (Demo)', 'NBFC & Financial Services', 'IN', 'active', ?)
  `).run(daysAgo(20), daysAgo(15));

  db.prepare(`
    INSERT OR IGNORE INTO merchants
      (id, organisation_id, name, merchant_code, business_type, website_url, settlement_currency, onboarding_status, sandbox_enabled, support_email, webhook_url, webhook_secret, created_at, updated_at)
    VALUES
      ('mer_verve_d2c', 'org_verve', 'Verve Retail D2C (Demo)', 'QP_VERVE_SBX', 'D2C Brand & E-Commerce', 'https://ververetail.example', 'INR', 'sandbox_active', 1, 'payments-ops@ververetail.example', 'https://ververetail.example/webhooks/quickpay', ?, ?, ?),
      ('mer_meridian_nbfc', 'org_meridian', 'Meridian FinServe NBFC (Demo)', 'QP_MERIDIAN_SBX', 'NBFC & Lending Collections', 'https://meridianfin.example', 'INR', 'sandbox_active', 1, 'treasury@meridianfin.example', 'https://meridianfin.example/api/webhooks/quickpay', ?, ?, ?)
  `).run(
    `whsec_demo_${generateSecretHex(16)}`, daysAgo(20), now,
    `whsec_demo_${generateSecretHex(16)}`, daysAgo(15), now
  );

  // 4. Demo Users (pending_claim with NULL password_hash — zero hardcoded passwords)
  const seedUsers: Array<[string, string, string, number, string | null, string]> = [
    ['usr_super_admin', 'alex.morgan@quickpay.local', 'Alex Morgan (Super Admin)', 1, null, 'super_admin'],
    ['usr_ops_admin', 'priya.nair@quickpay.local', 'Priya Nair (Payment Operations)', 1, null, 'payment_ops'],
    ['usr_sales_mgr', 'kavita.desai@quickpay.local', 'Kavita Desai (Sales Manager)', 1, null, 'sales_manager'],
    ['usr_kyc_rev', 'siddharth.verma@quickpay.local', 'Siddharth Verma (KYC Reviewer)', 1, null, 'kyc_reviewer'],
    ['usr_finance', 'meera.iyer@quickpay.local', 'Meera Iyer (Finance Lead)', 1, null, 'finance'],
    ['usr_auditor', 'arjun.kulkarni@quickpay.local', 'Arjun Kulkarni (Read-only Auditor)', 1, null, 'auditor'],
    ['usr_verve_admin', 'ananya.sharma@ververetail.example', 'Ananya Sharma (Verve Merchant Admin)', 0, 'mer_verve_d2c', 'merchant_admin'],
    ['usr_verve_analyst', 'rohan.mehta@ververetail.example', 'Rohan Mehta (Verve Analyst)', 0, 'mer_verve_d2c', 'merchant_analyst'],
    ['usr_verve_dev', 'dev.kapoor@ververetail.example', 'Dev Kapoor (Verve Developer)', 0, 'mer_verve_d2c', 'developer'],
    ['usr_meridian_admin', 'vikram.rao@meridianfin.example', 'Vikram Rao (Meridian Merchant Admin)', 0, 'mer_meridian_nbfc', 'merchant_admin'],
  ];

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (id, email, full_name, password_hash, status, is_platform_admin, platform_role, created_at, updated_at)
    VALUES (?, ?, ?, NULL, 'pending_claim', ?, ?, ?, ?)
  `);
  const updatePlatformRole = db.prepare(`
    UPDATE users SET platform_role = ? WHERE id = ? AND platform_role IS NULL AND is_platform_admin = 1
  `);
  const insertMU = db.prepare(`
    INSERT OR IGNORE INTO merchant_users (id, merchant_id, user_id, role_code, status, created_at)
    VALUES (?, ?, ?, ?, 'active', ?)
  `);

  for (const [id, email, fullName, isAdmin, merchantId, roleCode] of seedUsers) {
    insertUser.run(id, email, fullName, isAdmin, isAdmin === 1 ? roleCode : null, daysAgo(14), now);
    if (isAdmin === 1) {
      updatePlatformRole.run(roleCode, id);
    }
    if (merchantId) {
      insertMU.run(`mu_${merchantId}_${id}`, merchantId, id, roleCode, daysAgo(14));
    }
  }

  db.prepare(`
    INSERT OR REPLACE INTO platform_settings (key, value, updated_at)
    VALUES ('platform_admin_role_map', ?, ?)
  `).run(
    JSON.stringify({
      'alex.morgan@quickpay.local': 'super_admin',
      'priya.nair@quickpay.local': 'payment_ops',
      'kavita.desai@quickpay.local': 'sales_manager',
      'siddharth.verma@quickpay.local': 'kyc_reviewer',
      'meera.iyer@quickpay.local': 'finance',
      'arjun.kulkarni@quickpay.local': 'auditor',
    }),
    now
  );

  // 5. Provision providers, rules, transactions, refunds, settlements, recon, webhooks
  provisionDefaultProvidersForMerchant(db, 'mer_verve_d2c', now);
  provisionDefaultProvidersForMerchant(db, 'mer_meridian_nbfc', now);
  seedMerchantSampleTransactions(db, 'mer_verve_d2c', 'usr_verve_admin', 'Verve Retail D2C');
  seedMerchantSampleTransactions(db, 'mer_meridian_nbfc', 'usr_meridian_admin', 'Meridian FinServe NBFC');

  // 6. Demo API key metadata
  const dummyKeyHash1 = crypto.createHash('sha256').update('demo_placeholder_verve_01').digest('hex');
  const dummyKeyHash2 = crypto.createHash('sha256').update('demo_placeholder_meridian_01').digest('hex');
  db.prepare(`
    INSERT OR IGNORE INTO api_keys (id, merchant_id, name, key_prefix, key_hash, environment, scopes_json, status, last_used_at, created_by_user_id, created_at)
    VALUES
      ('key_verve_demo_1', 'mer_verve_d2c', 'Checkout Sandbox Key', 'qp_sbx_verve01', ?, 'sandbox', '["payments:write","refunds:write"]', 'active', ?, 'usr_verve_dev', ?),
      ('key_meridian_demo_1', 'mer_meridian_nbfc', 'Collections Sandbox Key', 'qp_sbx_merid01', ?, 'sandbox', '["payments:write"]', 'active', ?, 'usr_meridian_admin', ?)
  `).run(dummyKeyHash1, hoursAgo(2), daysAgo(10), dummyKeyHash2, hoursAgo(5), daysAgo(9));

  // 7. Seed CRM Leads (3 illustrative sample records — bulk 800+ database uses CSV import)
  db.prepare(`
    INSERT OR IGNORE INTO merchant_leads
      (id, legal_entity_name, brand_name, website_url, industry, business_category, entity_type, registered_state, gstin, pan, contact_person, designation, email, mobile, expected_monthly_gmv_minor, current_gateway, current_success_rate, avg_ticket_size_minor, expected_txn_volume, payment_methods_required_json, integration_type, stage, assigned_sales_manager, onboarding_owner, lead_source, priority, expected_closure_date, next_follow_up_date, internal_remarks, linked_merchant_id, created_at, updated_at)
    VALUES
      ('lead_demo_1', 'Verve Consumer Brands Pvt Ltd (Demo)', 'Verve Retail D2C', 'https://ververetail.example', 'D2C & E-Commerce', 'Apparel & Lifestyle', 'Private Limited', 'Maharashtra', '27AABCV1234F1Z5', 'AABCV1234F', 'Ananya Sharma', 'Head of Finance', 'ananya.sharma@ververetail.example', '+91-98200-11223', 450000000, 'Razorpay', 91.4, 240000, 18750, '["upi","card","wallet"]', 'API + Hosted Checkout', 'Active', 'kavita.desai@quickpay.local', 'priya.nair@quickpay.local', 'Founder Network (Demo)', 'strategic', ?, ?, 'Sample active sandbox merchant reference.', 'mer_verve_d2c', ?, ?),
      ('lead_demo_2', 'Aarav EdTech Systems Pvt Ltd (Demo)', 'Aarav Learn', 'https://aaravlearn.example', 'Education and digital services', 'Online Courses', 'Private Limited', 'Karnataka', '29AABCA4567H1Z9', 'AABCA4567H', 'Nikhil Rao', 'VP Engineering', 'nikhil@aaravlearn.example', '+91-99000-44556', 850000000, 'PayU', 88.9, 1200000, 7100, '["upi","card","netbanking"]', 'Server-to-Server API', 'Commercial discussion', 'kavita.desai@quickpay.local', 'priya.nair@quickpay.local', 'Inbound Demo', 'high', ?, ?, 'Requested commercial margin proposal between 0.05% and 0.08%.', NULL, ?, ?),
      ('lead_demo_3', 'Meridian FinServe NBFC Ltd (Demo)', 'Meridian FinServe', 'https://meridianfin.example', 'NBFCs and financial services', 'Digital Lending EMI', 'Public Limited', 'Delhi', '07AABCM9876K1Z2', 'AABCM9876K', 'Vikram Rao', 'Treasury Director', 'vikram.rao@meridianfin.example', '+91-98111-77889', 1500000000, 'Cashfree', 93.2, 650000, 23000, '["upi","netbanking","card"]', 'Orchestration + Webhooks', 'KYC under review', 'kavita.desai@quickpay.local', 'siddharth.verma@quickpay.local', 'Partner Referral (Demo)', 'strategic', ?, ?, 'Sample merchant in onboarding & KYC verification stage.', 'mer_meridian_nbfc', ?, ?)
  `).run(
    daysAgo(2).slice(0, 10), daysFromNow(14).slice(0, 10), daysAgo(22), now,
    daysFromNow(20).slice(0, 10), daysFromNow(3).slice(0, 10), daysAgo(9), now,
    daysFromNow(7).slice(0, 10), daysFromNow(2).slice(0, 10), daysAgo(15), now
  );

  db.prepare(`
    INSERT OR IGNORE INTO lead_activities (id, lead_id, activity_type, summary, actor_email, next_reminder_date, created_at)
    VALUES
      ('act_demo_1', 'lead_demo_2', 'proposal', 'Shared indicative orchestration commercial sheet (planning bracket 0.05%-0.08%).', 'kavita.desai@quickpay.local', ?, ?),
      ('act_demo_2', 'lead_demo_3', 'note', 'Bank proof and PAN verification queued for KYC Reviewer sign-off.', 'priya.nair@quickpay.local', ?, ?)
  `).run(daysFromNow(3).slice(0, 10), daysAgo(3), daysFromNow(2).slice(0, 10), daysAgo(2));

  db.prepare(`
    INSERT OR IGNORE INTO sales_targets (id, owner_email, owner_name, period_label, target_merchants, target_gmv_minor, achieved_merchants, achieved_gmv_minor, updated_at)
    VALUES
      ('stgt_1', 'kavita.desai@quickpay.local', 'Kavita Desai (Sales Manager)', 'Q4 Planning Target (Demo)', 12, 10000000000, 2, 14893800, ?)
  `).run(now);

  // 8. Merchant 7-Step Onboarding Applications
  db.prepare(`
    INSERT OR IGNORE INTO merchant_onboarding_apps
      (id, merchant_id, current_step, status, legal_entity_name, brand_name, constitution, registered_address, website_url, industry_category, incorporation_date, gst_status, gstin, pan_masked, cin_llpin, rep_name, rep_designation, rep_email, rep_phone, rep_authorisation_status, bank_account_holder, bank_name, bank_account_encrypted, bank_account_masked, bank_account_type, bank_ifsc, bank_verification_status, risk_classification, risk_checklist_json, activation_checklist_json, submitted_by_user_id, reviewer_user_id, reviewer_remarks, approved_at, created_at, updated_at)
    VALUES
      ('onb_verve', 'mer_verve_d2c', 7, 'approved', 'Verve Consumer Brands Pvt Ltd (Demo)', 'Verve Retail D2C', 'Private Limited', '104 Maker Maxity, BKC, Mumbai 400051', 'https://ververetail.example', 'D2C Apparel & Lifestyle', '2021-04-12', 'Registered', '27AABCV1234F1Z5', 'XXXXX1234F', 'U52100MH2021PTC112233', 'Ananya Sharma', 'Head of Finance', 'ananya.sharma@ververetail.example', '+91-98200-11223', 'authorized', 'Verve Consumer Brands Pvt Ltd', 'HDFC Bank Ltd', 'sbx_vault_ref_verve', 'XXXX-XXXX-8421', 'Current', 'HDFC0000240', 'verified', 'low', '{"businessCategory":true,"websiteContent":true,"productLegitimacy":true,"notProhibited":true,"entityVerified":true,"uboReviewed":true,"bankVerified":true}', '{"infoVerified":true,"docsAccepted":true,"commercialsApproved":true,"agreementCompleted":true,"providerConfigured":true,"credentialsProvisioned":true,"integrationTested":true,"uatCompleted":true,"goLiveAuthorised":true}', 'usr_verve_admin', 'usr_kyc_rev', 'Sandbox KYC verification approved under maker-checker review.', ?, ?, ?),
      ('onb_meridian', 'mer_meridian_nbfc', 5, 'in_review', 'Meridian FinServe NBFC Ltd (Demo)', 'Meridian FinServe', 'Public Limited', '42 Tolstoy Marg, Connaught Place, New Delhi 110001', 'https://meridianfin.example', 'NBFC Lending Collections', '2018-09-01', 'Registered', '07AABCM9876K1Z2', 'XXXXX9876K', 'U65999DL2018PLC098765', 'Vikram Rao', 'Treasury Director', 'vikram.rao@meridianfin.example', '+91-98111-77889', 'authorized', 'Meridian FinServe NBFC Ltd', 'ICICI Bank Ltd', 'sbx_vault_ref_meridian', 'XXXX-XXXX-3109', 'Current', 'ICIC0000007', 'pending', 'medium', '{"businessCategory":true,"websiteContent":true,"productLegitimacy":true,"notProhibited":true,"entityVerified":true,"uboReviewed":false,"bankVerified":false}', '{"infoVerified":true,"docsAccepted":false,"commercialsApproved":false,"agreementCompleted":false,"providerConfigured":true,"credentialsProvisioned":false,"integrationTested":false,"uatCompleted":false,"goLiveAuthorised":false}', 'usr_meridian_admin', NULL, 'Awaiting Board Resolution re-upload and final bank account ownership verification.', NULL, ?, ?)
  `).run(daysAgo(18), daysAgo(20), now, daysAgo(15), now);

  // 9. Provider Onboarding Profiles (PayU, Razorpay, Cashfree, Paytm, Stripe)
  const providerProfiles: Array<[string, string, string, string, string, string, string, string, string, string, number, string, string]> = [
    ['pop_razorpay', 'razorpay', 'Razorpay Software Private Limited', 'Razorpay', 'Aggregator / Gateway', 'https://razorpay.com', 'priya.nair@quickpay.local', 'partnerships@razorpay.example', 'tech-support@razorpay.example', 'Reseller / Orchestration Partner (Proposed)', 2, 'sandbox_testing', 'Sandbox credentials received'],
    ['pop_payu', 'payu', 'PayU Payments Private Limited', 'PayU', 'Enterprise Gateway', 'https://payu.in', 'priya.nair@quickpay.local', 'enterprise@payu.example', 'integration@payu.example', 'Enterprise Gateway Referral / Partner (Proposed)', 2, 'sandbox_testing', 'Sandbox credentials received'],
    ['pop_cashfree', 'cashfree', 'Cashfree Payments India Private Limited', 'Cashfree', 'UPI & Payouts Gateway', 'https://cashfree.com', 'priya.nair@quickpay.local', 'channels@cashfree.example', 'devsupport@cashfree.example', 'Reseller Tiered Commercial Model (Proposed)', 1, 'sandbox_testing', 'Technical integration'],
    ['pop_paytm', 'paytm', 'Paytm Payments Services Limited', 'Paytm', 'UPI & Wallet Aggregator', 'https://business.paytm.com', 'priya.nair@quickpay.local', 'aggregator-bd@paytm.example', 'pg-tech@paytm.example', 'Partner Routing Agreement (Proposed)', 2, 'sandbox_testing', 'Sandbox access requested'],
    ['pop_stripe', 'stripe', 'Stripe India Private Limited', 'Stripe', 'Global Card & Digital Infrastructure', 'https://stripe.com', 'alex.morgan@quickpay.local', 'platforms@stripe.example', 'support@stripe.example', 'Connect / Technology Partner (Proposed)', 3, 'sandbox_testing', 'Sandbox credentials received'],
  ];

  const insertPop = db.prepare(`
    INSERT OR IGNORE INTO provider_onboarding_profiles
      (id, provider_code, legal_name, brand_name, category, website_url, relationship_owner, business_contact, technical_contact, commercial_model, settlement_cycle_days, production_status, onboarding_stage, contract_start_date, contract_expiry_date, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const pp of providerProfiles) {
    insertPop.run(...pp, daysAgo(30).slice(0, 10), daysFromNow(335).slice(0, 10), now);
  }

  // Masked sandbox credential vault placeholders (encrypted placeholder blob only)
  const insertCredRef = db.prepare(`
    INSERT OR IGNORE INTO provider_credential_refs
      (id, provider_code, environment, label, encrypted_blob, masked_preview, version_number, is_active, created_by_email, created_at)
    VALUES (?, ?, 'sandbox', ?, ?, ?, 1, 1, 'alex.morgan@quickpay.local', ?)
  `);
  for (const code of ['razorpay', 'payu', 'cashfree', 'paytm', 'stripe']) {
    insertCredRef.run(
      `cred_${code}_v1`,
      code,
      `${code.toUpperCase()} Sandbox Adapter Placeholder`,
      `enc_sbx_placeholder_${generateSecretHex(12)}`,
      `sbx_${code}_••••••••9f2a`,
      daysAgo(14)
    );
  }

  // 10. Merchant-Provider Mappings
  const defaultMatrix = JSON.stringify({
    upi: 'enabled',
    card: 'enabled',
    netbanking: 'enabled',
    wallet: 'enabled',
    emi: 'pending',
    debit_emi: 'unsupported',
    pay_later: 'pending',
  });
  const defaultChecklist = JSON.stringify({
    midProvisioned: true,
    sandboxKeysConfigured: true,
    webhookVerified: true,
    uatPassed: true,
    commercialsLinked: true,
  });
  const insertMapping = db.prepare(`
    INSERT OR IGNORE INTO merchant_provider_mappings
      (id, merchant_id, provider_code, provider_merchant_ref, mid_ref, tid_ref, method_matrix_json, commercial_agreement_ref, integration_status, sandbox_status, production_status, activation_checklist_json, activated_at, last_tested_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', 'not_requested', ?, ?, ?, ?)
  `);
  for (const merchantId of ['mer_verve_d2c', 'mer_meridian_nbfc']) {
    for (const code of ['razorpay', 'payu', 'cashfree', 'paytm']) {
      insertMapping.run(
        `map_${merchantId}_${code}`,
        merchantId,
        code,
        `${code.toUpperCase()}_MER_${merchantId.slice(-4).toUpperCase()}`,
        `MID_${code.slice(0, 3).toUpperCase()}_${merchantId.slice(-4).toUpperCase()}`,
        `TID_${merchantId.slice(-4).toUpperCase()}_01`,
        defaultMatrix,
        `COMM-SBX-${merchantId.slice(-4).toUpperCase()}`,
        merchantId === 'mer_verve_d2c' ? 'active' : 'sandbox_configured',
        defaultChecklist,
        merchantId === 'mer_verve_d2c' ? daysAgo(12) : null,
        hoursAgo(6),
        now
      );
    }
  }

  // 11. Commercial Plans (0.03% - 0.10% = 3 to 10 bps indicative markup range) & Revenue Ledger
  db.prepare(`
    INSERT OR IGNORE INTO commercial_plans
      (id, merchant_id, provider_code, payment_method, txn_category, provider_cost_bps, merchant_price_bps, quickpay_markup_bps, revenue_share_pct, tax_pct, tier_rule_summary, effective_date, expiry_date, approval_status, approved_by_email, version_number, created_at)
    VALUES
      ('cpl_verve_cf', 'mer_verve_d2c', 'cashfree', 'upi', 'Domestic D2C', 160, 165, 5, 100, 18, 'Standard D2C UPI (5 bps = 0.05% planning markup)', ?, ?, 'approved', 'meera.iyer@quickpay.local', 1, ?),
      ('cpl_verve_rzp', 'mer_verve_d2c', 'razorpay', 'card', 'Domestic Card', 177, 185, 8, 100, 18, 'Standard D2C Card (8 bps = 0.08% planning markup)', ?, ?, 'approved', 'meera.iyer@quickpay.local', 1, ?),
      ('cpl_verve_payu', 'mer_verve_d2c', 'payu', 'all', 'Enterprise Fallback', 168, 175, 7, 100, 18, 'Netbanking & Wallet (7 bps = 0.07% planning markup)', ?, ?, 'approved', 'meera.iyer@quickpay.local', 1, ?),
      ('cpl_verve_paytm', 'mer_verve_d2c', 'paytm', 'upi', 'UPI & Wallet', 164, 170, 6, 100, 18, 'Paytm Sandbox Plan (6 bps = 0.06% planning markup)', ?, ?, 'approved', 'meera.iyer@quickpay.local', 1, ?),
      ('cpl_meridian_rzp', 'mer_meridian_nbfc', 'razorpay', 'all', 'NBFC Collections', 180, 185, 5, 100, 18, 'NBFC High-Ticket (5 bps = 0.05% planning markup)', ?, ?, 'pending_approval', NULL, 1, ?)
  `).run(
    daysAgo(30).slice(0, 10), daysFromNow(335).slice(0, 10), daysAgo(20),
    daysAgo(30).slice(0, 10), daysFromNow(335).slice(0, 10), daysAgo(20),
    daysAgo(30).slice(0, 10), daysFromNow(335).slice(0, 10), daysAgo(20),
    daysAgo(30).slice(0, 10), daysFromNow(335).slice(0, 10), daysAgo(20),
    daysAgo(15).slice(0, 10), daysFromNow(350).slice(0, 10), daysAgo(15)
  );

  // Backfill revenue ledger from existing captured transactions
  const revCount = (db.prepare('SELECT COUNT(*) as cnt FROM revenue_ledger').get() as { cnt: number }).cnt;
  if (revCount === 0) {
    const capturedTxns = db
      .prepare(`SELECT id, merchant_id, provider_code, amount_minor, fee_minor, created_at FROM transactions WHERE status IN ('captured', 'partially_refunded')`)
      .all() as Array<{ id: string; merchant_id: string; provider_code: string; amount_minor: number; fee_minor: number; created_at: string }>;
    const insertRev = db.prepare(`
      INSERT OR IGNORE INTO revenue_ledger
        (id, transaction_id, merchant_id, provider_code, commercial_plan_id, eligible_gmv_minor, provider_cost_minor, merchant_charge_minor, quickpay_revenue_minor, tax_minor, commission_status, recorded_at)
      VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const t of capturedTxns) {
      const markupBps = 6; // 0.06% planning illustrative markup
      const qpRev = Math.round((t.amount_minor * markupBps) / 10000);
      const provCost = Math.max(0, t.fee_minor - qpRev);
      const tax = Math.round(qpRev * 0.18);
      insertRev.run(
        `rev_${t.id}`,
        t.id,
        t.merchant_id,
        t.provider_code,
        t.amount_minor,
        provCost,
        t.fee_minor,
        qpRev,
        tax,
        t.merchant_id === 'mer_verve_d2c' ? 'earned' : 'pending',
        t.created_at
      );
    }
  }

  // 12. Sample Disputes
  db.prepare(`
    INSERT OR IGNORE INTO disputes
      (id, transaction_id, merchant_id, provider_code, reason, amount_minor, currency, dispute_date, response_deadline, stage, evidence_required, evidence_doc_ids_json, merchant_response, provider_response, final_outcome, created_at, updated_at)
    VALUES
      ('dsp_demo_1', 'txn_mer_verve_d2c_2', 'mer_verve_d2c', 'razorpay', 'Customer claimed non-receipt of order ORD-8842', 1450000, 'INR', ?, ?, 'evidence_requested', 'Invoice copy, courier POD tracking receipt, and customer acknowledgement', '[]', '', 'Awaiting merchant evidence submission', '', ?, ?),
      ('dsp_demo_2', 'txn_mer_meridian_nbfc_8', 'mer_meridian_nbfc', 'razorpay', 'Duplicate debit inquiry on EMI installment', 980000, 'INR', ?, ?, 'under_provider_review', 'Loan ledger schedule and authorization log', '[]', 'Submitted borrower EMI statement and payment intent reference.', 'Under acquiring bank review', '', ?, ?)
  `).run(
    daysAgo(2).slice(0, 10), daysFromNow(4).slice(0, 10), daysAgo(2), now,
    daysAgo(5).slice(0, 10), daysFromNow(2).slice(0, 10), daysAgo(5), now
  );

  // 13. Sample Reconciliation Exception
  db.prepare(`
    INSERT OR IGNORE INTO reconciliation_exceptions
      (id, batch_id, merchant_id, transaction_id, provider_code, exception_type, difference_minor, reason, assigned_owner_email, investigation_status, resolution_notes, resolved_at, created_at)
    VALUES
      ('exc_demo_1', NULL, 'mer_verve_d2c', 'txn_mer_verve_d2c_3', 'payu', 'amount_mismatch', 2500, 'Simulated 25.00 INR fee rounding variance between internal calculation and settlement report.', 'meera.iyer@quickpay.local', 'investigating', 'Checking provider GST-on-MDR rounding rule in PayU annexure.', NULL, ?)
  `).run(hoursAgo(6));

  // 14. Ops Alert Rules, Sample Alerts & Notifications
  db.prepare(`
    INSERT OR IGNORE INTO ops_alert_rules (id, code, name, metric_key, threshold_value, comparison, priority, is_enabled, updated_at)
    VALUES
      ('ar_sr_floor', 'SUCCESS_RATE_FLOOR', 'Platform Success Rate Floor (%)', 'success_rate_pct', 90, 'lt', 'high', 1, ?),
      ('ar_prov_down', 'PROVIDER_UNAVAILABLE', 'Provider Adapter Unavailable', 'down_providers', 0, 'gt', 'critical', 1, ?),
      ('ar_latency', 'LATENCY_SPIKE', 'Average Latency Spike (ms)', 'avg_latency_ms', 800, 'gt', 'medium', 1, ?),
      ('ar_recon', 'RECON_MISMATCH_OPEN', 'Unresolved Reconciliation Exceptions', 'open_recon_exceptions', 0, 'gt', 'medium', 1, ?),
      ('ar_wh_fail', 'WEBHOOK_FAILURE_SPIKE', 'Failed Webhook Deliveries', 'failed_webhooks', 2, 'gt', 'high', 1, ?)
  `).run(now, now, now, now, now);

  db.prepare(`
    INSERT OR IGNORE INTO ops_alerts
      (id, rule_code, title, priority, status, owner_email, provider_code, merchant_id, observed_value, root_cause, resolution_notes, triggered_at, resolved_at)
    VALUES
      ('alt_demo_1', 'RECON_MISMATCH_OPEN', 'Open reconciliation variance of INR 25.00 on PayU settlement check', 'medium', 'acknowledged', 'meera.iyer@quickpay.local', 'payu', 'mer_verve_d2c', 'Variance: INR 25.00', 'Simulated MDR rounding mismatch', 'Assigned to Finance team for exception review.', ?, NULL),
      ('alt_demo_2', 'DISPUTE_DEADLINE_SOON', 'Dispute response deadline approaching within 96 hours (ORD-8842)', 'high', 'open', NULL, 'razorpay', 'mer_verve_d2c', 'INR 14,500.00 exposure', 'Evidence requested from merchant', '', ?, NULL)
  `).run(hoursAgo(5), hoursAgo(3));

  db.prepare(`
    INSERT OR IGNORE INTO notifications (id, recipient_scope, merchant_id, category, title, body, delivery_channel, is_read, created_at)
    VALUES
      ('notif_plat_1', 'platform', NULL, 'onboarding', 'Meridian FinServe NBFC awaiting Board Resolution', 'Meridian FinServe onboarding dossier is in KYC review pending final document verification.', 'in_app_simulated', 0, ?),
      ('notif_verve_1', 'merchant', 'mer_verve_d2c', 'dispute', 'Evidence requested for Dispute #dsp_demo_1', 'Upload invoice and courier POD for ORD-8842 before the response deadline.', 'in_app_simulated', 0, ?),
      ('notif_meridian_1', 'merchant', 'mer_meridian_nbfc', 'kyc', 'Document verification reminder', 'Please upload Board Resolution and cancelled cheque for Step 4 & Step 5 completion.', 'email_simulated', 0, ?)
  `).run(hoursAgo(4), hoursAgo(3), hoursAgo(12));

  // 15. Initial Audit Logs
  const auditCount = (db.prepare('SELECT COUNT(*) as cnt FROM audit_logs').get() as { cnt: number }).cnt;
  if (auditCount === 0) {
    db.prepare(`
      INSERT INTO audit_logs (id, actor_user_id, actor_email, actor_role, merchant_id, action, entity_type, entity_id, details_json, ip_address, created_at)
      VALUES
        ('aud_seed_1', 'usr_super_admin', 'alex.morgan@quickpay.local', 'super_admin', 'mer_verve_d2c', 'merchant.provisioned', 'merchant', 'mer_verve_d2c', '{"sandbox":true}', '127.0.0.1', ?),
        ('aud_seed_2', 'usr_verve_admin', 'ananya.sharma@ververetail.example', 'merchant_admin', 'mer_verve_d2c', 'routing_rule.created', 'routing_rule', 'rule_mer_verve_d2c_upi', '{"target":"cashfree"}', '127.0.0.1', ?),
        ('aud_seed_3', 'usr_meridian_admin', 'vikram.rao@meridianfin.example', 'merchant_admin', 'mer_meridian_nbfc', 'merchant.provisioned', 'merchant', 'mer_meridian_nbfc', '{"sandbox":true}', '127.0.0.1', ?)
    `).run(daysAgo(20), daysAgo(12), daysAgo(15));
  }
}
