import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { getProviderAdapter } from '../adapters/index.ts';
import type {
  FailureCategory,
  PaymentAttemptRecord,
  PaymentMethod,
  ProviderCode,
  RoutingDecisionTrace,
  TransactionRecord,
} from '../../shared/types.ts';
import { writeAuditLog } from './auditService.ts';
import {
  evaluateDeterministicRouting,
  loadMerchantProviderConfigs,
  loadMerchantRoutingRules,
} from './routingEngine.ts';
import { signWebhookPayload } from './webhookService.ts';

export interface CreateSandboxPaymentInput {
  merchantId: string;
  actorUserId: string | null;
  actorEmail: string;
  actorRole: string;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  paymentMethod: PaymentMethod;
  customerRef: string;
  customerEmail?: string;
  orderRef: string;
  description?: string;
  simulateOutcome?: 'auto' | 'succeed' | 'fail' | 'timeout';
  simulatePrimaryFail?: boolean;
  ipAddress?: string;
}

export interface CreateSandboxPaymentResult {
  idempotentReplay: boolean;
  paymentIntentId: string;
  status: string;
  transaction: TransactionRecord | null;
  attempts: PaymentAttemptRecord[];
  routingTrace: RoutingDecisionTrace;
}

export function classifyFailureCategory(errorCode: string | null): FailureCategory | null {
  if (!errorCode) return null;
  const code = errorCode.toUpperCase();
  if (code.includes('TIMEOUT')) return 'Provider timeout';
  if (code.includes('INSUFFICIENT')) return 'Insufficient funds';
  if (code.includes('DO_NOT_HONOUR') || code.includes('DECLINE')) return 'Do not honour';
  if (code.includes('INVALID')) return 'Invalid payment details';
  if (code.includes('AUTH')) return 'Authentication failure';
  if (code.includes('ISSUER')) return 'Issuer unavailable';
  if (code.includes('NETWORK')) return 'Network error';
  if (code.includes('RISK')) return 'Risk rejection';
  if (code.includes('CONFIG') || code.includes('UNAVAILABLE')) return 'Merchant configuration issue';
  if (code.includes('TECH') || code.includes('ERROR')) return 'Technical error';
  return 'Unknown or unmapped error';
}

export function executeSandboxPayment(
  db: DatabaseSync,
  input: CreateSandboxPaymentInput
): CreateSandboxPaymentResult {
  // 1. Idempotency check
  const existingIntent = db
    .prepare(
      `SELECT id, status, routing_reason_json FROM payment_intents
       WHERE merchant_id = ? AND idempotency_key = ?`
    )
    .get(input.merchantId, input.idempotencyKey) as
    | { id: string; status: string; routing_reason_json: string }
    | undefined;

  if (existingIntent) {
    const existingTxn = db
      .prepare('SELECT * FROM transactions WHERE payment_intent_id = ?')
      .get(existingIntent.id) as Record<string, unknown> | undefined;
    const existingAttempts = db
      .prepare('SELECT * FROM payment_attempts WHERE payment_intent_id = ? ORDER BY attempt_number ASC')
      .all(existingIntent.id) as Array<Record<string, unknown>>;

    return {
      idempotentReplay: true,
      paymentIntentId: existingIntent.id,
      status: existingIntent.status,
      transaction: existingTxn ? mapTransactionRow(existingTxn) : null,
      attempts: existingAttempts.map(mapAttemptRow),
      routingTrace: JSON.parse(existingIntent.routing_reason_json) as RoutingDecisionTrace,
    };
  }

  // 2. Load merchant webhook config & routing state
  const merchantRow = db
    .prepare('SELECT webhook_url, webhook_secret FROM merchants WHERE id = ?')
    .get(input.merchantId) as { webhook_url: string; webhook_secret: string } | undefined;

  if (!merchantRow) {
    throw new Error('Merchant not found.');
  }

  const configs = loadMerchantProviderConfigs(db, input.merchantId);
  const rules = loadMerchantRoutingRules(db, input.merchantId);
  const routingTrace = evaluateDeterministicRouting({
    configs,
    rules,
    paymentMethod: input.paymentMethod,
    amountMinor: input.amountMinor,
    currency: input.currency,
  });

  const now = new Date().toISOString();
  const intentId = `pi_${crypto.randomBytes(8).toString('hex')}`;

  if (!routingTrace.selectedProvider) {
    db.prepare(
      `INSERT INTO payment_intents
        (id, merchant_id, idempotency_key, amount_minor, currency, payment_method, customer_ref, customer_email, order_ref, description, status, selected_provider_code, routing_reason_json, metadata_json, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'failed', NULL, ?, ?, ?, ?)`
    ).run(
      intentId,
      input.merchantId,
      input.idempotencyKey,
      input.amountMinor,
      input.currency.toUpperCase(),
      input.paymentMethod,
      input.customerRef,
      input.customerEmail ?? '',
      input.orderRef,
      input.description ?? '',
      JSON.stringify(routingTrace),
      JSON.stringify({ sandbox: true }),
      now,
      now
    );

    return {
      idempotentReplay: false,
      paymentIntentId: intentId,
      status: 'failed',
      transaction: null,
      attempts: [],
      routingTrace,
    };
  }

  db.prepare(
    `INSERT INTO payment_intents
      (id, merchant_id, idempotency_key, amount_minor, currency, payment_method, customer_ref, customer_email, order_ref, description, status, selected_provider_code, routing_reason_json, metadata_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'processing', ?, ?, ?, ?, ?)`
  ).run(
    intentId,
    input.merchantId,
    input.idempotencyKey,
    input.amountMinor,
    input.currency.toUpperCase(),
    input.paymentMethod,
    input.customerRef,
    input.customerEmail ?? '',
    input.orderRef,
    input.description ?? '',
    routingTrace.selectedProvider,
    JSON.stringify(routingTrace),
    JSON.stringify({ sandbox: true }),
    now,
    now
  );

  // 3. Execute attempt #1 on selected provider
  const attempts: PaymentAttemptRecord[] = [];
  const primaryProvider = routingTrace.selectedProvider;
  const primaryCfg = configs.find((c) => c.providerCode === primaryProvider)!;
  const primaryAdapter = getProviderAdapter(primaryProvider);

  const primaryRes = primaryAdapter.authorizeSandboxPayment({
    paymentIntentId: intentId,
    amountMinor: input.amountMinor,
    currency: input.currency,
    paymentMethod: input.paymentMethod,
    customerRef: input.customerRef,
    orderRef: input.orderRef,
    providerHealth: primaryCfg.healthStatus,
    simulateOutcome: input.simulatePrimaryFail ? 'fail' : input.simulateOutcome,
  });

  const att1Id = `att_${crypto.randomBytes(7).toString('hex')}`;
  db.prepare(
    `INSERT INTO payment_attempts
      (id, payment_intent_id, merchant_id, attempt_number, provider_code, status, provider_ref, latency_ms, routing_decision, error_code, error_message, request_payload_json, response_payload_json, created_at)
     VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    att1Id,
    intentId,
    input.merchantId,
    primaryProvider,
    primaryRes.succeeded ? 'succeeded' : 'failed',
    primaryRes.providerRef,
    primaryRes.latencyMs,
    routingTrace.summary,
    primaryRes.errorCode,
    primaryRes.errorMessage,
    JSON.stringify({ amountMinor: input.amountMinor, method: input.paymentMethod }),
    JSON.stringify(primaryRes.rawSimulatedPayload),
    now
  );

  attempts.push({
    id: att1Id,
    paymentIntentId: intentId,
    attemptNumber: 1,
    providerCode: primaryProvider,
    status: primaryRes.succeeded ? 'succeeded' : 'failed',
    providerRef: primaryRes.providerRef,
    latencyMs: primaryRes.latencyMs,
    routingDecision: routingTrace.summary,
    errorCode: primaryRes.errorCode,
    errorMessage: primaryRes.errorMessage,
    createdAt: now,
  });

  let finalProvider: ProviderCode = primaryProvider;
  let finalCfg = primaryCfg;
  let finalRes = primaryRes;
  let finalExplanation = routingTrace.summary;

  // 4. Deterministic fallback if attempt #1 failed and fallback provider exists
  if (!primaryRes.succeeded && routingTrace.fallbackProvider && input.simulateOutcome !== 'fail') {
    const fbCode = routingTrace.fallbackProvider;
    const fbCfg = configs.find((c) => c.providerCode === fbCode);
    if (fbCfg) {
      const fbAdapter = getProviderAdapter(fbCode);
      const fbRes = fbAdapter.authorizeSandboxPayment({
        paymentIntentId: intentId,
        amountMinor: input.amountMinor,
        currency: input.currency,
        paymentMethod: input.paymentMethod,
        customerRef: input.customerRef,
        orderRef: input.orderRef,
        providerHealth: fbCfg.healthStatus,
        simulateOutcome: input.simulateOutcome === 'timeout' ? 'auto' : input.simulateOutcome,
      });

      const att2Id = `att_${crypto.randomBytes(7).toString('hex')}`;
      const fbDecision = `Primary ${primaryProvider} failed (${primaryRes.errorCode}); failed over to ${fbCfg.displayLabel}.`;
      db.prepare(
        `INSERT INTO payment_attempts
          (id, payment_intent_id, merchant_id, attempt_number, provider_code, status, provider_ref, latency_ms, routing_decision, error_code, error_message, request_payload_json, response_payload_json, created_at)
         VALUES (?, ?, ?, 2, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        att2Id,
        intentId,
        input.merchantId,
        fbCode,
        fbRes.succeeded ? 'succeeded' : 'failed',
        fbRes.providerRef,
        fbRes.latencyMs,
        fbDecision,
        fbRes.errorCode,
        fbRes.errorMessage,
        JSON.stringify({ amountMinor: input.amountMinor, method: input.paymentMethod }),
        JSON.stringify(fbRes.rawSimulatedPayload),
        now
      );

      attempts.push({
        id: att2Id,
        paymentIntentId: intentId,
        attemptNumber: 2,
        providerCode: fbCode,
        status: fbRes.succeeded ? 'succeeded' : 'failed',
        providerRef: fbRes.providerRef,
        latencyMs: fbRes.latencyMs,
        routingDecision: fbDecision,
        errorCode: fbRes.errorCode,
        errorMessage: fbRes.errorMessage,
        createdAt: now,
      });

      finalProvider = fbCode;
      finalCfg = fbCfg;
      finalRes = fbRes;
      finalExplanation = fbDecision;
      routingTrace.fallbackUsed = true;
      routingTrace.selectedProvider = fbCode;
      routingTrace.summary = fbDecision;
    }
  }

  // 5. Persist final intent & transaction state
  const finalIntentStatus = finalRes.succeeded ? 'succeeded' : 'failed';
  const finalTxnStatus = finalRes.succeeded ? 'captured' : 'failed';
  const feeMinor = Math.round((input.amountMinor * finalCfg.feeBps) / 10000);
  const netAmountMinor = finalRes.succeeded ? input.amountMinor - feeMinor : 0;
  const failCategory = finalRes.succeeded ? null : classifyFailureCategory(finalRes.errorCode);

  db.prepare(
    `UPDATE payment_intents
     SET status = ?, selected_provider_code = ?, routing_reason_json = ?, updated_at = ?
     WHERE id = ?`
  ).run(finalIntentStatus, finalProvider, JSON.stringify(routingTrace), now, intentId);

  const txnId = `txn_${crypto.randomBytes(8).toString('hex')}`;
  db.prepare(
    `INSERT INTO transactions
      (id, payment_intent_id, merchant_id, provider_code, payment_method, amount_minor, currency, fee_minor, net_amount_minor, status, provider_txn_id, customer_ref, order_ref, routing_explanation, failure_category, provider_response_code, provider_response_desc, is_demo_data, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
  ).run(
    txnId,
    intentId,
    input.merchantId,
    finalProvider,
    input.paymentMethod,
    input.amountMinor,
    input.currency.toUpperCase(),
    feeMinor,
    netAmountMinor,
    finalTxnStatus,
    finalRes.providerTxnId,
    input.customerRef,
    input.orderRef,
    finalExplanation,
    failCategory,
    finalRes.errorCode ?? '00_APPROVED',
    finalRes.errorMessage ?? 'Sandbox payment authorized and captured',
    now,
    now
  );

  // 6. Emit signed outbound sandbox webhook event
  const eventType = finalRes.succeeded ? 'payment.captured' : 'payment.failed';
  const webhookPayload = JSON.stringify({
    event: eventType,
    sandbox: true,
    merchantId: input.merchantId,
    paymentIntentId: intentId,
    transactionId: txnId,
    provider: finalProvider,
    amountMinor: input.amountMinor,
    currency: input.currency.toUpperCase(),
    status: finalTxnStatus,
    createdAt: now,
  });
  const sigHeader = signWebhookPayload(webhookPayload, merchantRow.webhook_secret);
  db.prepare(
    `INSERT INTO webhook_events
      (id, merchant_id, event_type, source, provider_code, target_url, payload_json, signature_header, delivery_status, http_status, attempt_count, created_at, delivered_at)
     VALUES (?, ?, ?, 'platform_outbound', ?, ?, ?, ?, 'delivered', 200, 1, ?, ?)`
  ).run(
    `wh_${crypto.randomBytes(7).toString('hex')}`,
    input.merchantId,
    eventType,
    finalProvider,
    merchantRow.webhook_url || 'https://merchant-sandbox.example/webhooks/quickpay',
    webhookPayload,
    sigHeader,
    now,
    now
  );

  // 7. Create pending reconciliation record + revenue ledger entry for captured txns
  if (finalRes.succeeded) {
    db.prepare(
      `INSERT INTO reconciliation_records
        (id, merchant_id, transaction_id, settlement_id, provider_code, expected_amount_minor, settled_amount_minor, variance_minor, match_status, notes, reconciled_at)
       VALUES (?, ?, ?, NULL, ?, ?, 0, ?, 'pending', 'Awaiting sandbox settlement batch', ?)`
    ).run(
      `rec_${crypto.randomBytes(7).toString('hex')}`,
      input.merchantId,
      txnId,
      finalProvider,
      netAmountMinor,
      netAmountMinor,
      now
    );

    const plan = db
      .prepare(
        `SELECT * FROM commercial_plans
         WHERE merchant_id = ? AND provider_code = ? AND approval_status = 'approved'
           AND (payment_method = ? OR payment_method = 'all')
         ORDER BY CASE WHEN payment_method = ? THEN 0 ELSE 1 END, version_number DESC
         LIMIT 1`
      )
      .get(input.merchantId, finalProvider, input.paymentMethod, input.paymentMethod) as
      | {
          id: string;
          provider_cost_bps: number;
          merchant_price_bps: number;
          quickpay_markup_bps: number;
          tax_pct: number;
        }
      | undefined;

    const markupBps = plan ? plan.quickpay_markup_bps : 6;
    const qpRevenueMinor = Math.round((input.amountMinor * markupBps) / 10000);
    const providerCostMinor = plan
      ? Math.round((input.amountMinor * plan.provider_cost_bps) / 10000)
      : Math.max(0, feeMinor - qpRevenueMinor);
    const merchantChargeMinor = plan
      ? Math.round((input.amountMinor * plan.merchant_price_bps) / 10000)
      : feeMinor;
    const taxMinor = Math.round((qpRevenueMinor * (plan?.tax_pct ?? 18)) / 100);

    db.prepare(
      `INSERT OR IGNORE INTO revenue_ledger
        (id, transaction_id, merchant_id, provider_code, commercial_plan_id, eligible_gmv_minor, provider_cost_minor, merchant_charge_minor, quickpay_revenue_minor, tax_minor, commission_status, recorded_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `rev_${txnId}`,
      txnId,
      input.merchantId,
      finalProvider,
      plan?.id ?? null,
      input.amountMinor,
      providerCostMinor,
      merchantChargeMinor,
      qpRevenueMinor,
      taxMinor,
      plan ? 'earned' : 'expected',
      now
    );
  } else {
    // Check if failed txn should trigger an ops alert based on active alert rules
    if (finalRes.errorCode?.includes('TIMEOUT')) {
      db.prepare(
        `INSERT INTO ops_alerts
          (id, rule_code, title, priority, status, provider_code, merchant_id, observed_value, root_cause, resolution_notes, triggered_at)
         VALUES (?, 'LATENCY_SPIKE', ?, 'high', 'open', ?, ?, ?, 'Simulated provider timeout during authorization', '', ?)`
      ).run(
        `alt_${crypto.randomBytes(6).toString('hex')}`,
        `Sandbox timeout observed on ${finalProvider} for order ${input.orderRef}`,
        finalProvider,
        input.merchantId,
        `${finalRes.errorCode}`,
        now
      );
    }
  }

  writeAuditLog({
    actorUserId: input.actorUserId,
    actorEmail: input.actorEmail,
    actorRole: input.actorRole,
    merchantId: input.merchantId,
    action: `sandbox_payment.${finalTxnStatus}`,
    entityType: 'transaction',
    entityId: txnId,
    details: {
      provider: finalProvider,
      amountMinor: input.amountMinor,
      method: input.paymentMethod,
      fallbackUsed: routingTrace.fallbackUsed,
      failureCategory: failCategory,
    },
    ipAddress: input.ipAddress,
  });

  const savedTxn = db.prepare('SELECT * FROM transactions WHERE id = ?').get(txnId) as Record<
    string,
    unknown
  >;

  return {
    idempotentReplay: false,
    paymentIntentId: intentId,
    status: finalIntentStatus,
    transaction: mapTransactionRow(savedTxn),
    attempts,
    routingTrace,
  };
}

export function mapTransactionRow(row: Record<string, unknown>): TransactionRecord {
  return {
    id: String(row.id),
    paymentIntentId: String(row.payment_intent_id),
    merchantId: String(row.merchant_id),
    merchantName: row.merchant_name ? String(row.merchant_name) : undefined,
    providerCode: row.provider_code as ProviderCode,
    paymentMethod: row.payment_method as PaymentMethod,
    amountMinor: Number(row.amount_minor),
    currency: String(row.currency),
    feeMinor: Number(row.fee_minor),
    netAmountMinor: Number(row.net_amount_minor),
    status: row.status as TransactionRecord['status'],
    providerTxnId: String(row.provider_txn_id),
    customerRef: String(row.customer_ref),
    orderRef: String(row.order_ref),
    routingExplanation: String(row.routing_explanation),
    failureCategory: row.failure_category ? String(row.failure_category) : null,
    providerResponseCode: row.provider_response_code ? String(row.provider_response_code) : null,
    providerResponseDesc: row.provider_response_desc ? String(row.provider_response_desc) : null,
    isDemoData: Number(row.is_demo_data) === 1,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapAttemptRow(row: Record<string, unknown>): PaymentAttemptRecord {
  return {
    id: String(row.id),
    paymentIntentId: String(row.payment_intent_id),
    attemptNumber: Number(row.attempt_number),
    providerCode: row.provider_code as ProviderCode,
    status: String(row.status),
    providerRef: String(row.provider_ref),
    latencyMs: Number(row.latency_ms),
    routingDecision: String(row.routing_decision),
    errorCode: row.error_code ? String(row.error_code) : null,
    errorMessage: row.error_message ? String(row.error_message) : null,
    createdAt: String(row.created_at),
  };
}
