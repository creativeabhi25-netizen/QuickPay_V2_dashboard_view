import { describe, expect, it } from 'vitest';
import { createInitialOsState } from '../src/os/seedData.ts';
import {
  addTestMoney,
  computeRoutingRecommendation,
  resetAllDemoData,
  resetWalletOnly,
  reviewReconciliationException,
  runReconciliationPass,
  simulatePayment,
  simulateRefund,
} from '../src/os/storeEngine.ts';
import {
  ALL_PROVIDERS,
  MOCK_PROVIDER_ADAPTERS,
} from '../src/os/adapters/providerAdapters.ts';
import {
  buildCsvString,
  formatInrPaise,
  sanitizeCsvCell,
} from '../src/os/formatters.ts';

describe('QUICKPAY Merchant Operating System — 12 Acceptance Tests', () => {
  it('TEST 1: Workspace starts in Demo Mode with ₹10,000.00 wallet & 2,200 seeded transactions', () => {
    const state = createInitialOsState();
    expect(state.workspace.businessName).toBe('Acme Commerce');
    expect(state.workspace.merchantId).toBe('ACME-IND-001');
    expect(state.workspace.mode).toBe('DEMO');
    expect(state.workspace.currency).toBe('INR');
    expect(state.workspace.timezone).toBe('Asia/Kolkata');
    expect(state.wallet.balancePaise).toBe(1_000_000); // ₹10,000.00 in paise
    expect(state.transactions.length).toBe(2200);
    expect(formatInrPaise(state.wallet.balancePaise)).toContain('10,000.00');
  });

  it('TEST 2: Adding ₹5,000 test money updates balance, credits counter & ledger cleanly; rejects invalid/over-cap inputs', () => {
    const initial = createInitialOsState();
    const badNeg = addTestMoney(initial, {
      amountInr: -500,
      description: 'Negative test',
      idempotencyKey: 'bad_neg',
      actor: 'QA',
    });
    expect(badNeg.ok).toBe(false);

    const overCap = addTestMoney(initial, {
      amountInr: 150_000,
      description: 'Over ₹1,00,000 limit',
      idempotencyKey: 'over_cap',
      actor: 'QA',
    });
    expect(overCap.ok).toBe(false);

    const added = addTestMoney(initial, {
      amountInr: 5000,
      description: 'QA top-up',
      idempotencyKey: 'topup_5000_1',
      actor: 'QA',
    });
    expect(added.ok).toBe(true);
    expect(added.state.wallet.balancePaise).toBe(1_500_000); // ₹15,000.00
    expect(added.state.wallet.totalCreditsPaise).toBe(1_500_000);
    expect(added.ledgerEntry?.entryType).toBe('DEMO_CREDIT');

    // Idempotent duplicate guard prevents second credit
    const dup = addTestMoney(added.state, {
      amountInr: 5000,
      description: 'QA top-up duplicate',
      idempotencyKey: 'topup_5000_1',
      actor: 'QA',
    });
    expect(dup.ok).toBe(true);
    expect(dup.duplicate).toBe(true);
    expect(dup.state.wallet.balancePaise).toBe(1_500_000);
  });

  it('TEST 3: Wallet-funded simulated payment of ₹1,200 atomically debits wallet & creates transaction + audit log', () => {
    const s0 = createInitialOsState();
    const res = simulatePayment(s0, {
      orderId: 'ORD-TEST-3',
      customerName: 'Aarav Test',
      amountInr: 1200,
      method: 'UPI',
      routingStrategy: 'balanced_score',
      fundingMode: 'wallet',
      scenario: 'successful',
      description: 'Wallet test checkout',
      idempotencyKey: 'pay_1200_1',
      actor: 'QA',
    });

    expect(res.ok).toBe(true);
    expect(res.transaction?.status).toBe('Successful');
    expect(res.transaction?.fundingMode).toBe('wallet');
    expect(res.state.wallet.balancePaise).toBe(880_000); // ₹8,800.00
    expect(res.state.wallet.merchantTestLedgerPaise).toBe(120_000);
    expect(res.ledgerEntry?.entryType).toBe('DEMO_DEBIT');
    expect(res.state.transactions[0]?.txnid).toBe(res.transaction?.txnid);
    expect(res.state.auditLogs[0]?.eventType).toBe('DEMO_WALLET_PAYMENT_DEBIT');
  });

  it('TEST 4: Wallet payment exceeding balance fails clearly without negative balance or debit entry', () => {
    const s0 = createInitialOsState(); // ₹10,000.00
    const res = simulatePayment(s0, {
      orderId: 'ORD-OVER-4',
      customerName: 'Test User',
      amountInr: 25000,
      method: 'UPI',
      routingStrategy: 'highest_success',
      fundingMode: 'wallet',
      scenario: 'successful',
      description: 'Over balance test',
      idempotencyKey: 'pay_over_1',
      actor: 'QA',
    });
    expect(res.ok).toBe(false);
    expect(res.error).toContain('Insufficient');
    expect(res.state.wallet.balancePaise).toBe(1_000_000);
    expect(res.state.walletLedger.length).toBe(s0.walletLedger.length);
  });

  it('TEST 5: Duplicate idempotency key prevents double wallet debit & double transaction creation', () => {
    const s0 = createInitialOsState();
    const first = simulatePayment(s0, {
      orderId: 'ORD-DUP-5',
      customerName: 'Test User',
      amountInr: 500,
      method: 'UPI',
      routingStrategy: 'lowest_latency',
      fundingMode: 'wallet',
      scenario: 'successful',
      description: 'Idempotency check',
      idempotencyKey: 'idem_fixed_5',
      actor: 'QA',
    });
    expect(first.ok).toBe(true);
    expect(first.state.wallet.balancePaise).toBe(950_000);

    const second = simulatePayment(first.state, {
      orderId: 'ORD-DUP-5',
      customerName: 'Test User',
      amountInr: 500,
      method: 'UPI',
      routingStrategy: 'lowest_latency',
      fundingMode: 'wallet',
      scenario: 'successful',
      description: 'Idempotency check retry',
      idempotencyKey: 'idem_fixed_5',
      actor: 'QA',
    });
    expect(second.ok).toBe(true);
    expect(second.duplicate).toBe(true);
    expect(second.state.wallet.balancePaise).toBe(950_000);
    expect(second.state.transactions.length).toBe(first.state.transactions.length);
  });

  it('TEST 6: Refunding wallet-funded transaction credits wallet back & blocks over-refund', () => {
    const s0 = createInitialOsState();
    const paid = simulatePayment(s0, {
      orderId: 'ORD-REF-6',
      customerName: 'Refund User',
      amountInr: 2000,
      method: 'Credit Card',
      routingStrategy: 'highest_success',
      fundingMode: 'wallet',
      scenario: 'successful',
      description: 'Refund test payment',
      idempotencyKey: 'pay_ref_6',
      actor: 'QA',
    });
    expect(paid.state.wallet.balancePaise).toBe(800_000);

    const txnId = paid.transaction!.id;
    const overRefund = simulateRefund(paid.state, {
      transactionId: txnId,
      amountInr: 2500,
      reason: 'Too large',
      actor: 'QA',
    });
    expect(overRefund.ok).toBe(false);

    const partialRefund = simulateRefund(paid.state, {
      transactionId: txnId,
      amountInr: 1200,
      reason: 'Partial QA refund',
      actor: 'QA',
    });
    expect(partialRefund.ok).toBe(true);
    expect(partialRefund.state.wallet.balancePaise).toBe(920_000); // ₹8,000 + ₹1,200
    expect(partialRefund.ledgerEntry?.entryType).toBe('DEMO_REFUND_CREDIT');
    expect(partialRefund.state.auditLogs[0]?.eventType).toBe('DEMO_WALLET_REFUND_CREDIT');
  });

  it('TEST 7: All 6 mock provider adapters implement full contract + sandbox API specs cleanly', () => {
    const state = createInitialOsState();
    expect(ALL_PROVIDERS).toEqual([
      'PayU',
      'Razorpay',
      'PhonePe',
      'Paytm',
      'Cashfree',
      'Pay10',
    ]);

    for (const p of ALL_PROVIDERS) {
      const adapter = MOCK_PROVIDER_ADAPTERS[p];
      const health = adapter.getHealth();
      expect(health.connectionStatus).toBe('MOCK PROVIDER / SIMULATED');
      expect(health.sandboxSpec.sandboxEndpoint.length).toBeGreaterThan(5);

      const txns = adapter.fetchTransactions({ limit: 5 }, state.transactions);
      expect(txns.length).toBeGreaterThan(0);
      expect(adapter.fetchTransaction(txns[0].txnid, state.transactions)?.id).toBe(txns[0].id);

      const settlements = adapter.fetchSettlements({}, state.settlements);
      expect(settlements.length).toBeGreaterThan(0);

      expect(adapter.mapProviderStatus({ status: 'captured' })).toBe('Successful');
      const mapped = adapter.mapProviderTransaction({
        externalRef: 'EXT-1',
        status: 'declined',
        amountPaise: 50000,
        method: 'UPI',
      });
      expect(mapped.status).toBe('Failed');
      expect(mapped.amountPaise).toBe(50000);
    }

    // Verify captured sandbox API docs specifically for PayU, Razorpay, Cashfree
    expect(MOCK_PROVIDER_ADAPTERS.PayU.getHealth().sandboxSpec.sandboxEndpoint).toContain(
      'https://test.payu.in'
    );
    expect(MOCK_PROVIDER_ADAPTERS.Razorpay.getHealth().sandboxSpec.docsUrl).toContain(
      'razorpay.com/docs/payments/dashboard/account-settings/api-keys'
    );
    expect(MOCK_PROVIDER_ADAPTERS.Cashfree.getHealth().sandboxSpec.sandboxEndpoint).toContain(
      'https://sandbox.cashfree.com/pg/orders'
    );
  });

  it('TEST 8: Smart Routing Simulator selects expected winners across strategies & logs recommendation', () => {
    const s0 = createInitialOsState();
    const lowestLatency = computeRoutingRecommendation(s0, {
      method: 'UPI',
      amountPaise: 150000,
      strategy: 'lowest_latency',
    });
    expect(lowestLatency.recommendation.recommendedProvider).toBe('PhonePe'); // 175ms lowest

    const lowestCost = computeRoutingRecommendation(s0, {
      method: 'UPI',
      amountPaise: 150000,
      strategy: 'lowest_cost',
    });
    expect(lowestCost.recommendation.recommendedProvider).toBe('Pay10'); // 1.4% lowest
    expect(lowestCost.nextState.auditLogs[0]?.eventType).toBe('ROUTING_RECOMMENDATION');
  });

  it('TEST 9: Settlement batches enforce Net = Gross - Fees - Tax - Adjustments invariant', () => {
    const s0 = createInitialOsState();
    expect(s0.settlements.length).toBe(18);
    for (const batch of s0.settlements) {
      expect(batch.netSettlementPaise).toBe(
        batch.grossPaise - batch.feesPaise - batch.taxPaise - batch.adjustmentsPaise
      );
    }
  });

  it('TEST 10: Reconciliation identifies all 5 exception categories & records manual review without auto-resolving', () => {
    const s0 = createInitialOsState();
    const categories = new Set(s0.reconciliations.map((r) => r.exceptionType));
    expect(categories.has('Amount mismatch')).toBe(true);
    expect(categories.has('Missing provider record')).toBe(true);
    expect(categories.has('Duplicate record')).toBe(true);
    expect(categories.has('Settlement mismatch')).toBe(true);
    expect(categories.has('Timing mismatch')).toBe(true);

    const openTarget = s0.reconciliations.find((r) => r.reviewStatus === 'Open')!;
    const afterRun = runReconciliationPass(s0, 30, 'QA');
    expect(afterRun.reconSummary.unmatchedCount).toBeGreaterThan(0);

    const reviewed = reviewReconciliationException(afterRun, {
      exceptionId: openTarget.id,
      reviewStatus: 'Resolved',
      reviewerNote: 'Verified manually against simulated settlement.',
      actor: 'QA Reviewer',
    });
    const updatedEx = reviewed.reconciliations.find((r) => r.id === openTarget.id)!;
    expect(updatedEx.reviewStatus).toBe('Resolved');
    expect(updatedEx.resolutionHistory[0]?.note).toContain('Verified manually');
    expect(reviewed.auditLogs[0]?.eventType).toBe('RECONCILIATION_REVIEWED');
  });

  it('TEST 11: CSV generator sanitizes formula injection prefixes & quotes commas safely', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe(`"'=CMD(""calc"")"`);
    expect(sanitizeCsvCell('+100')).toBe(`'+100`);
    const csv = buildCsvString(['ColA', 'ColB'], [['=SUM(A1)', 'Acme, India']]);
    expect(csv).toContain(`'=SUM(A1)`);
    expect(csv).toContain(`"Acme, India"`);
  });

  it('TEST 12: Reset Wallet Only preserves 2,200 transactions; Reset All restores initial seed workspace cleanly', () => {
    const s0 = createInitialOsState();
    const topup = addTestMoney(s0, {
      amountInr: 7500,
      description: 'Before reset',
      idempotencyKey: 'pre_reset_12',
      actor: 'QA',
    });
    const paid = simulatePayment(topup.state, {
      orderId: 'ORD-RST-12',
      customerName: 'Test User',
      amountInr: 1000,
      method: 'UPI',
      routingStrategy: 'balanced_score',
      fundingMode: 'wallet',
      scenario: 'successful',
      description: 'Payment before reset',
      idempotencyKey: 'pay_rst_12',
      actor: 'QA',
    });

    const walletReset = resetWalletOnly(paid.state, 'QA');
    expect(walletReset.wallet.balancePaise).toBe(1_000_000);
    expect(walletReset.transactions.length).toBe(2201); // Preserved simulated txn!

    const fullReset = resetAllDemoData('QA');
    expect(fullReset.wallet.balancePaise).toBe(1_000_000);
    expect(fullReset.transactions.length).toBe(2200);
  });
});
