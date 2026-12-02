import { ALL_PROVIDERS, MOCK_PROVIDER_ADAPTERS } from './adapters/providerAdapters.ts';
import { formatInrPaise } from './formatters.ts';
import {
  INITIAL_DEMO_WALLET_PAISE,
  createInitialOsState,
} from './seedData.ts';
import type {
  AuditLogEvent,
  DemoRefund,
  DemoTransaction,
  DisputeStatus,
  FundingMode,
  PaymentMethod,
  PaymentStatus,
  ProviderName,
  QuickPayOsState,
  ReconciliationException,
  RoutingRecommendationLog,
  RoutingRule,
  RoutingStrategy,
  TestScenarioMode,
  WalletLedgerEntry,
} from './types.ts';

export const MAX_SINGLE_TOPUP_PAISE = 10_000_000; // ₹1,00,000
export const MAX_CUMULATIVE_WALLET_PAISE = 100_000_000; // ₹10,00,000

let seqCounter = 1000;
function nextRef(prefix: string): string {
  seqCounter += 1;
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${seqCounter}`;
}

export interface WalletTopupResult {
  ok: boolean;
  duplicate?: boolean;
  error?: string;
  state: QuickPayOsState;
  ledgerEntry?: WalletLedgerEntry;
  auditEvent?: AuditLogEvent;
}

export function addTestMoney(
  state: QuickPayOsState,
  input: {
    amountInr: number;
    description: string;
    referenceNote?: string;
    idempotencyKey: string;
    actor: string;
  }
): WalletTopupResult {
  if (!Number.isFinite(input.amountInr) || input.amountInr <= 0) {
    return {
      ok: false,
      error: 'Top-up amount must be a positive INR amount.',
      state,
    };
  }
  const amountPaise = Math.round(input.amountInr * 100);
  if (amountPaise <= 0) {
    return {
      ok: false,
      error: 'Top-up amount must be greater than ₹0.00.',
      state,
    };
  }
  if (amountPaise > MAX_SINGLE_TOPUP_PAISE) {
    return {
      ok: false,
      error: 'Maximum single top-up limit is ₹1,00,000.00.',
      state,
    };
  }

  const existingDup = state.walletLedger.find(
    (e) => e.idempotencyKey === input.idempotencyKey && e.entryType === 'DEMO_CREDIT'
  );
  if (existingDup) {
    return {
      ok: true,
      duplicate: true,
      state,
      ledgerEntry: existingDup,
    };
  }

  const nextBalance = state.wallet.balancePaise + amountPaise;
  if (nextBalance > MAX_CUMULATIVE_WALLET_PAISE) {
    return {
      ok: false,
      error: `Exceeds maximum cumulative demo wallet limit of ${formatInrPaise(MAX_CUMULATIVE_WALLET_PAISE)}.`,
      state,
    };
  }

  const nowIso = new Date().toISOString();
  const ledgerRef = nextRef('WLT-CR');
  const noteSuffix = input.referenceNote?.trim() ? ` (${input.referenceNote.trim()})` : '';

  const entry: WalletLedgerEntry = {
    id: `wl_${Date.now()}_${seqCounter}`,
    ledgerRef,
    entryType: 'DEMO_CREDIT',
    amountPaise,
    balanceBeforePaise: state.wallet.balancePaise,
    balanceAfterPaise: nextBalance,
    description: `${input.description.trim() || 'Manual Demo Top-up'}${noteSuffix}`,
    relatedPaymentRef: input.referenceNote?.trim() || ledgerRef,
    idempotencyKey: input.idempotencyKey,
    status: 'COMPLETED',
    actor: input.actor,
    createdAt: nowIso,
  };

  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter}`,
    eventId: nextRef('AUD'),
    eventType: 'DEMO_WALLET_CREDIT',
    actor: input.actor,
    reference: ledgerRef,
    summary: `Added ${formatInrPaise(amountPaise)} test money to demo wallet.`,
    beforeValue: formatInrPaise(state.wallet.balancePaise),
    afterValue: formatInrPaise(nextBalance),
    createdAt: nowIso,
  };

  const nextState: QuickPayOsState = {
    ...state,
    wallet: {
      ...state.wallet,
      balancePaise: nextBalance,
      totalCreditsPaise: state.wallet.totalCreditsPaise + amountPaise,
      txCount: state.wallet.txCount + 1,
      updatedAt: nowIso,
    },
    walletLedger: [entry, ...state.walletLedger],
    auditLogs: [auditEvent, ...state.auditLogs],
  };

  return { ok: true, state: nextState, ledgerEntry: entry, auditEvent };
}

export function computeRoutingRecommendation(
  state: QuickPayOsState,
  input: {
    method: PaymentMethod;
    amountPaise: number;
    strategy: RoutingStrategy;
  }
): {
  recommendation: RoutingRecommendationLog;
  auditEvent: AuditLogEvent;
  nextState: QuickPayOsState;
} {
  const candidates = ALL_PROVIDERS.filter((p) => {
    const toggle = state.providerToggles[p];
    const health = MOCK_PROVIDER_ADAPTERS[p].getHealth();
    return (
      toggle?.enabled !== false &&
      health.supportedMethods.includes(input.method)
    );
  });

  const pool = candidates.length > 0 ? candidates : ALL_PROVIDERS;
  const scored = pool.map((p) => {
    const health = MOCK_PROVIDER_ADAPTERS[p].getHealth();
    const priority = state.providerToggles[p]?.priority ?? 6;
    let score = 0;
    if (input.strategy === 'highest_success') {
      score = health.benchmarkSuccessRate;
    } else if (input.strategy === 'lowest_cost') {
      score = 100 - health.illustrativeFeePct * 10;
    } else if (input.strategy === 'lowest_latency') {
      score = 1000 - health.avgLatencyMs;
    } else if (input.strategy === 'fixed_priority') {
      score = 100 - priority;
    } else {
      score =
        health.benchmarkSuccessRate * 1.4 -
        health.illustrativeFeePct * 8 -
        health.avgLatencyMs / 60;
    }

    return {
      provider: p,
      score: Number(score.toFixed(2)),
      successRate: health.benchmarkSuccessRate,
      feePct: health.illustrativeFeePct,
      latencyMs: health.avgLatencyMs,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const best = scored[0];

  const matchingRule = state.routingRules.find(
    (r) =>
      r.isActive &&
      (r.method === 'ALL' || r.method === input.method) &&
      input.amountPaise >= r.minAmountPaise &&
      input.amountPaise <= r.maxAmountPaise
  );

  const strategyReasonMap: Record<RoutingStrategy, string> = {
    highest_success: `Highest simulated benchmark success rate (${best.successRate}%) for ${input.method}.`,
    lowest_cost: `Lowest illustrative fee benchmark (${best.feePct}%) among enabled mock adapters.`,
    lowest_latency: `Lowest simulated average latency (${best.latencyMs} ms) for ${input.method}.`,
    balanced_score: `Highest composite simulated score combining success (${best.successRate}%), cost (${best.feePct}%), and latency (${best.latencyMs} ms).`,
    fixed_priority: `Highest merchant-configured fixed priority rank (${matchingRule?.name ?? 'Default Priority'}).`,
  };

  const nowIso = new Date().toISOString();
  const recommendation: RoutingRecommendationLog = {
    id: `rt_${Date.now()}_${seqCounter++}`,
    method: input.method,
    amountPaise: input.amountPaise,
    strategy: input.strategy,
    recommendedProvider: best.provider,
    reason: `${strategyReasonMap[input.strategy]} (Recommendation only — simulated benchmark inputs)`,
    benchmarkSuccessRate: best.successRate,
    illustrativeFeePct: best.feePct,
    latencyMs: best.latencyMs,
    alternatives: scored.slice(1),
    createdAt: nowIso,
  };

  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter++}`,
    eventId: nextRef('AUD'),
    eventType: 'ROUTING_RECOMMENDATION',
    actor: state.workspace.role,
    reference: best.provider,
    summary: `Simulated ${input.strategy} recommendation for ${input.method} (${formatInrPaise(input.amountPaise)}): ${best.provider}.`,
    createdAt: nowIso,
  };

  return {
    recommendation,
    auditEvent,
    nextState: {
      ...state,
      routingHistory: [recommendation, ...state.routingHistory].slice(0, 40),
      auditLogs: [auditEvent, ...state.auditLogs],
    },
  };
}

export interface SimulatePaymentInput {
  orderId: string;
  customerName: string;
  amountInr: number;
  method: PaymentMethod;
  preferredProvider?: ProviderName;
  routingStrategy: RoutingStrategy;
  fundingMode: FundingMode;
  scenario: TestScenarioMode;
  description: string;
  idempotencyKey: string;
  actor: string;
}

export interface SimulatePaymentResult {
  ok: boolean;
  duplicate?: boolean;
  error?: string;
  state: QuickPayOsState;
  transaction?: DemoTransaction;
  ledgerEntry?: WalletLedgerEntry;
  auditEvent?: AuditLogEvent;
}

export function simulatePayment(
  state: QuickPayOsState,
  input: SimulatePaymentInput
): SimulatePaymentResult {
  if (!Number.isFinite(input.amountInr) || input.amountInr <= 0) {
    return { ok: false, error: 'Payment amount must be greater than ₹0.00.', state };
  }
  const amountPaise = Math.round(input.amountInr * 100);
  if (amountPaise <= 0) {
    return { ok: false, error: 'Invalid payment amount.', state };
  }

  // Idempotency guard: prevent duplicate payment or double wallet debit
  const existingTxn = state.transactions.find(
    (t) => t.idempotencyKey === input.idempotencyKey
  );
  if (existingTxn) {
    return {
      ok: true,
      duplicate: true,
      state,
      transaction: existingTxn,
    };
  }

  // Wallet balance enforcement
  if (
    input.fundingMode === 'wallet' &&
    (input.scenario === 'insufficient_balance' || amountPaise > state.wallet.balancePaise)
  ) {
    return {
      ok: false,
      error: `Insufficient demo wallet balance (${formatInrPaise(state.wallet.balancePaise)} available, ${formatInrPaise(amountPaise)} required). Add test money first.`,
      state,
    };
  }

  if (input.scenario === 'insufficient_balance') {
    return {
      ok: false,
      error: 'Simulated scenario rejected: Insufficient balance.',
      state,
    };
  }

  const routed = computeRoutingRecommendation(state, {
    method: input.method,
    amountPaise,
    strategy: input.routingStrategy,
  });
  const selectedProvider = input.preferredProvider || routed.recommendation.recommendedProvider;

  let outcomeStatus: PaymentStatus = 'Successful';
  let failureReason = '';
  if (input.scenario === 'failed') {
    outcomeStatus = 'Failed';
    failureReason = 'Simulated scenario: Card / UPI payment declined (DEMO_FAIL).';
  } else if (input.scenario === 'pending') {
    outcomeStatus = 'Pending';
  } else if (input.scenario === 'provider_timeout') {
    outcomeStatus = 'Failed';
    failureReason = 'Simulated scenario: Mock provider response timeout (DEMO_E504).';
  } else if (input.scenario === 'provider_unavailable') {
    outcomeStatus = 'Failed';
    failureReason = `Simulated scenario: ${selectedProvider} mock adapter unavailable (DEMO_503).`;
  }

  const nowIso = new Date().toISOString();
  const txnid = nextRef('QP-SIM');
  const orderId = input.orderId.trim() || nextRef('ORD-ACME');

  const txn: DemoTransaction = {
    id: `txn_${Date.now()}_${seqCounter++}`,
    txnid,
    orderId,
    idempotencyKey: input.idempotencyKey,
    customerName: input.customerName.trim() || 'Demo Customer',
    provider: selectedProvider,
    method: input.method,
    amountPaise,
    currency: 'INR',
    status: outcomeStatus,
    settlementStatus: outcomeStatus === 'Successful' ? 'Expected' : 'Expected',
    fundingMode: input.fundingMode,
    refundedPaise: 0,
    failureReason,
    description: input.description.trim() || `Sandbox checkout via ${selectedProvider}`,
    routingStrategy: input.routingStrategy,
    isSimulated: true,
    createdAt: nowIso,
  };

  let nextWallet = state.wallet;
  let nextLedger = state.walletLedger;
  let debitEntry: WalletLedgerEntry | undefined;

  if (input.fundingMode === 'wallet' && outcomeStatus === 'Successful') {
    const balanceBefore = state.wallet.balancePaise;
    const balanceAfter = balanceBefore - amountPaise;
    const ledgerRef = nextRef('WLT-DB');
    debitEntry = {
      id: `wl_${Date.now()}_${seqCounter++}`,
      ledgerRef,
      entryType: 'DEMO_DEBIT',
      amountPaise,
      balanceBeforePaise: balanceBefore,
      balanceAfterPaise: balanceAfter,
      description: `Wallet-funded simulated payment (${txnid})`,
      relatedPaymentRef: txnid,
      idempotencyKey: input.idempotencyKey,
      status: 'COMPLETED',
      actor: input.actor,
      createdAt: nowIso,
    };
    nextWallet = {
      ...state.wallet,
      balancePaise: balanceAfter,
      merchantTestLedgerPaise: state.wallet.merchantTestLedgerPaise + amountPaise,
      totalDebitsPaise: state.wallet.totalDebitsPaise + amountPaise,
      txCount: state.wallet.txCount + 1,
      updatedAt: nowIso,
    };
    nextLedger = [debitEntry, ...state.walletLedger];
  }

  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter++}`,
    eventId: nextRef('AUD'),
    eventType:
      input.fundingMode === 'wallet' && outcomeStatus === 'Successful'
        ? 'DEMO_WALLET_PAYMENT_DEBIT'
        : 'DEMO_PAYMENT_SIMULATED',
    actor: input.actor,
    reference: txnid,
    summary: `Simulated ${input.fundingMode === 'wallet' ? 'wallet-funded' : 'provider'} payment ${txnid} (${formatInrPaise(amountPaise)}) via ${selectedProvider} -> ${outcomeStatus}.`,
    beforeValue:
      input.fundingMode === 'wallet' ? formatInrPaise(state.wallet.balancePaise) : undefined,
    afterValue:
      input.fundingMode === 'wallet' ? formatInrPaise(nextWallet.balancePaise) : undefined,
    createdAt: nowIso,
  };

  return {
    ok: true,
    state: {
      ...state,
      wallet: nextWallet,
      walletLedger: nextLedger,
      transactions: [txn, ...state.transactions],
      auditLogs: [auditEvent, ...state.auditLogs],
    },
    transaction: txn,
    ledgerEntry: debitEntry,
    auditEvent,
  };
}

export function simulateRefund(
  state: QuickPayOsState,
  input: {
    transactionId: string;
    amountInr: number;
    reason: string;
    actor: string;
    forceStatus?: DemoRefund['status'];
  }
): {
  ok: boolean;
  error?: string;
  state: QuickPayOsState;
  refund?: DemoRefund;
  ledgerEntry?: WalletLedgerEntry;
  auditEvent?: AuditLogEvent;
} {
  const target = state.transactions.find((t) => t.id === input.transactionId);
  if (!target) {
    return { ok: false, error: 'Selected transaction was not found.', state };
  }
  if (target.status !== 'Successful') {
    return { ok: false, error: 'Only Successful transactions can be refunded.', state };
  }
  if (!Number.isFinite(input.amountInr) || input.amountInr <= 0) {
    return { ok: false, error: 'Refund amount must be positive.', state };
  }
  const amountPaise = Math.round(input.amountInr * 100);
  const remainingPaise = target.amountPaise - target.refundedPaise;
  if (amountPaise > remainingPaise) {
    return {
      ok: false,
      error: `Refund exceeds remaining refundable amount (${formatInrPaise(remainingPaise)}).`,
      state,
    };
  }

  const refundStatus: DemoRefund['status'] = input.forceStatus ?? 'Successful';
  const nowIso = new Date().toISOString();
  const refundRef = nextRef('QPREF-SIM');

  const refund: DemoRefund = {
    id: `ref_${Date.now()}_${seqCounter++}`,
    refundRef,
    transactionId: target.id,
    txnid: target.txnid,
    provider: target.provider,
    fundingMode: target.fundingMode,
    amountPaise,
    status: refundStatus,
    reason: input.reason.trim() || 'Demo refund requested',
    createdAt: nowIso,
  };

  const nextTransactions = state.transactions.map((t) =>
    t.id === target.id && refundStatus !== 'Failed'
      ? { ...t, refundedPaise: t.refundedPaise + amountPaise }
      : t
  );

  let nextWallet = state.wallet;
  let nextLedger = state.walletLedger;
  let creditEntry: WalletLedgerEntry | undefined;

  if (target.fundingMode === 'wallet' && refundStatus === 'Successful') {
    const before = state.wallet.balancePaise;
    const after = Math.min(MAX_CUMULATIVE_WALLET_PAISE, before + amountPaise);
    creditEntry = {
      id: `wl_${Date.now()}_${seqCounter++}`,
      ledgerRef: nextRef('WLT-RF'),
      entryType: 'DEMO_REFUND_CREDIT',
      amountPaise,
      balanceBeforePaise: before,
      balanceAfterPaise: after,
      description: `Simulated refund credit for ${target.txnid} (${refundRef})`,
      relatedPaymentRef: target.txnid,
      idempotencyKey: `refund_${refundRef}`,
      status: 'COMPLETED',
      actor: input.actor,
      createdAt: nowIso,
    };
    nextWallet = {
      ...state.wallet,
      balancePaise: after,
      merchantTestLedgerPaise: Math.max(0, state.wallet.merchantTestLedgerPaise - amountPaise),
      totalRefundsPaise: state.wallet.totalRefundsPaise + amountPaise,
      txCount: state.wallet.txCount + 1,
      updatedAt: nowIso,
    };
    nextLedger = [creditEntry, ...state.walletLedger];
  } else if (refundStatus === 'Successful') {
    nextWallet = {
      ...state.wallet,
      totalRefundsPaise: state.wallet.totalRefundsPaise + amountPaise,
      updatedAt: nowIso,
    };
  }

  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter++}`,
    eventId: nextRef('AUD'),
    eventType:
      target.fundingMode === 'wallet' && refundStatus === 'Successful'
        ? 'DEMO_WALLET_REFUND_CREDIT'
        : 'DEMO_REFUND_SIMULATED',
    actor: input.actor,
    reference: refundRef,
    summary: `Simulated ${refundStatus} refund ${refundRef} (${formatInrPaise(amountPaise)}) for ${target.txnid}.`,
    beforeValue: formatInrPaise(state.wallet.balancePaise),
    afterValue: formatInrPaise(nextWallet.balancePaise),
    createdAt: nowIso,
  };

  return {
    ok: true,
    state: {
      ...state,
      wallet: nextWallet,
      walletLedger: nextLedger,
      transactions: nextTransactions,
      refunds: [refund, ...state.refunds],
      auditLogs: [auditEvent, ...state.auditLogs],
    },
    refund,
    ledgerEntry: creditEntry,
    auditEvent,
  };
}

export function runReconciliationPass(
  state: QuickPayOsState,
  timeWindowMinutes: number,
  actor: string
): QuickPayOsState {
  const nowIso = new Date().toISOString();
  const unresolvedCount = state.reconciliations.filter(
    (r) => r.reviewStatus !== 'Resolved'
  ).length;
  const matchedCount = Math.max(0, state.transactions.length - unresolvedCount);

  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter++}`,
    eventId: nextRef('AUD'),
    eventType: 'RECONCILIATION_RUN',
    actor,
    reference: `WIN-${timeWindowMinutes}M`,
    summary: `Executed reconciliation pass (±${timeWindowMinutes} min window): ${matchedCount} matched, ${unresolvedCount} flagged exceptions retained for manual review.`,
    createdAt: nowIso,
  };

  return {
    ...state,
    reconSummary: {
      lastRunAt: nowIso,
      matchedCount,
      unmatchedCount: unresolvedCount,
      timeWindowMinutes,
    },
    auditLogs: [auditEvent, ...state.auditLogs],
  };
}

export function reviewReconciliationException(
  state: QuickPayOsState,
  input: {
    exceptionId: string;
    reviewStatus: ReconciliationException['reviewStatus'];
    reviewerNote: string;
    actor: string;
  }
): QuickPayOsState {
  const target = state.reconciliations.find((r) => r.id === input.exceptionId);
  if (!target) return state;

  const nowIso = new Date().toISOString();
  const updated = state.reconciliations.map((r) =>
    r.id === input.exceptionId
      ? {
          ...r,
          reviewStatus: input.reviewStatus,
          reviewerNote: input.reviewerNote.trim(),
          resolutionHistory: [
            {
              actor: input.actor,
              status: input.reviewStatus,
              note: input.reviewerNote.trim() || 'Reviewed in demo workspace',
              timestamp: nowIso,
            },
            ...r.resolutionHistory,
          ],
        }
      : r
  );

  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter++}`,
    eventId: nextRef('AUD'),
    eventType: 'RECONCILIATION_REVIEWED',
    actor: input.actor,
    reference: target.exceptionRef,
    summary: `Reviewed reconciliation exception ${target.exceptionRef} (${target.exceptionType}) -> ${input.reviewStatus}. Note: ${input.reviewerNote.trim() || 'None'}`,
    beforeValue: target.reviewStatus,
    afterValue: input.reviewStatus,
    createdAt: nowIso,
  };

  const unresolvedCount = updated.filter((r) => r.reviewStatus !== 'Resolved').length;

  return {
    ...state,
    reconciliations: updated,
    reconSummary: {
      ...state.reconSummary,
      matchedCount: Math.max(0, state.transactions.length - unresolvedCount),
      unmatchedCount: unresolvedCount,
    },
    auditLogs: [auditEvent, ...state.auditLogs],
  };
}

export function updateDisputeStatus(
  state: QuickPayOsState,
  input: {
    disputeId: string;
    status: DisputeStatus;
    evidenceStatus: 'Pending upload' | 'Uploaded (Demo)' | 'Accepted' | 'Not required';
    notes: string;
    actor: string;
  }
): QuickPayOsState {
  const target = state.disputes.find((d) => d.id === input.disputeId);
  if (!target) return state;

  const nowIso = new Date().toISOString();
  const nextDisputes = state.disputes.map((d) =>
    d.id === input.disputeId
      ? {
          ...d,
          status: input.status,
          evidenceStatus: input.evidenceStatus,
          notes: input.notes.trim(),
        }
      : d
  );

  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter++}`,
    eventId: nextRef('AUD'),
    eventType: 'DISPUTE_UPDATED',
    actor: input.actor,
    reference: target.disputeRef,
    summary: `Updated dispute ${target.disputeRef} status to ${input.status} (${input.evidenceStatus}).`,
    beforeValue: target.status,
    afterValue: input.status,
    createdAt: nowIso,
  };

  return {
    ...state,
    disputes: nextDisputes,
    auditLogs: [auditEvent, ...state.auditLogs],
  };
}

export function toggleRoutingRule(
  state: QuickPayOsState,
  ruleId: string,
  actor: string
): QuickPayOsState {
  const rule = state.routingRules.find((r) => r.id === ruleId);
  if (!rule) return state;
  const nowIso = new Date().toISOString();
  const nextRules = state.routingRules.map((r) =>
    r.id === ruleId ? { ...r, isActive: !r.isActive } : r
  );
  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter++}`,
    eventId: nextRef('AUD'),
    eventType: 'ROUTING_RULE_TOGGLED',
    actor,
    reference: rule.name,
    summary: `${rule.isActive ? 'Disabled' : 'Enabled'} routing rule "${rule.name}".`,
    beforeValue: String(rule.isActive),
    afterValue: String(!rule.isActive),
    createdAt: nowIso,
  };
  return {
    ...state,
    routingRules: nextRules,
    auditLogs: [auditEvent, ...state.auditLogs],
  };
}

export function addRoutingRule(
  state: QuickPayOsState,
  ruleInput: Omit<RoutingRule, 'id'>,
  actor: string
): QuickPayOsState {
  const nowIso = new Date().toISOString();
  const created: RoutingRule = {
    ...ruleInput,
    id: `rule_${Date.now()}_${seqCounter++}`,
  };
  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter++}`,
    eventId: nextRef('AUD'),
    eventType: 'ROUTING_RULE_CREATED',
    actor,
    reference: created.name,
    summary: `Created simulated routing rule "${created.name}" (${created.strategy} -> ${created.preferredProvider}).`,
    createdAt: nowIso,
  };
  return {
    ...state,
    routingRules: [created, ...state.routingRules],
    auditLogs: [auditEvent, ...state.auditLogs],
  };
}

export function resetWalletOnly(state: QuickPayOsState, actor: string): QuickPayOsState {
  const nowIso = new Date().toISOString();
  const prevBalance = state.wallet.balancePaise;
  const resetLedgerEntry: WalletLedgerEntry = {
    id: `wl_rst_${Date.now()}_${seqCounter++}`,
    ledgerRef: nextRef('WLT-RST'),
    entryType: 'DEMO_RESET',
    amountPaise: INITIAL_DEMO_WALLET_PAISE,
    balanceBeforePaise: prevBalance,
    balanceAfterPaise: INITIAL_DEMO_WALLET_PAISE,
    description: 'Wallet reset to initial ₹10,000.00 seed balance (unrelated data preserved)',
    relatedPaymentRef: 'WALLET_RESET',
    idempotencyKey: `reset_${Date.now()}_${seqCounter}`,
    status: 'COMPLETED',
    actor,
    createdAt: nowIso,
  };

  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter++}`,
    eventId: nextRef('AUD'),
    eventType: 'DEMO_WALLET_RESET',
    actor,
    reference: resetLedgerEntry.ledgerRef,
    summary: 'Reset demo wallet balance to ₹10,000.00 seed state while preserving transactions, settlements, and audit records.',
    beforeValue: formatInrPaise(prevBalance),
    afterValue: formatInrPaise(INITIAL_DEMO_WALLET_PAISE),
    createdAt: nowIso,
  };

  return {
    ...state,
    wallet: {
      balancePaise: INITIAL_DEMO_WALLET_PAISE,
      merchantTestLedgerPaise: 0,
      totalCreditsPaise: INITIAL_DEMO_WALLET_PAISE,
      totalDebitsPaise: 0,
      totalRefundsPaise: 0,
      txCount: 1,
      updatedAt: nowIso,
    },
    walletLedger: [resetLedgerEntry],
    auditLogs: [auditEvent, ...state.auditLogs],
  };
}

export function resetAllDemoData(actor: string): QuickPayOsState {
  const fresh = createInitialOsState();
  const nowIso = new Date().toISOString();
  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter++}`,
    eventId: nextRef('AUD'),
    eventType: 'DEMO_FULL_RESET',
    actor,
    reference: fresh.workspace.merchantId,
    summary: 'Performed full workspace reset restoring 2,200 seeded transactions and ₹10,000.00 demo wallet.',
    createdAt: nowIso,
  };
  return {
    ...fresh,
    auditLogs: [auditEvent, ...fresh.auditLogs],
  };
}

export function restoreSampleTransactions(
  state: QuickPayOsState,
  actor: string
): QuickPayOsState {
  const fresh = createInitialOsState();
  const nowIso = new Date().toISOString();
  const auditEvent: AuditLogEvent = {
    id: `aud_${Date.now()}_${seqCounter++}`,
    eventId: nextRef('AUD'),
    eventType: 'DEMO_TRANSACTIONS_RESTORED',
    actor,
    reference: fresh.workspace.merchantId,
    summary: `Restored ${fresh.transactions.length} synthetic sample transactions while preserving current demo wallet balance (${formatInrPaise(state.wallet.balancePaise)}).`,
    createdAt: nowIso,
  };
  return {
    ...state,
    transactions: fresh.transactions,
    auditLogs: [auditEvent, ...state.auditLogs],
  };
}
