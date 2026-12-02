import type {
  AuditLogEvent,
  DemoDispute,
  DemoRefund,
  DemoSettlementBatch,
  DemoTransaction,
  MerchantIntelProfile,
  MerchantSegment,
  PaymentMethod,
  PaymentStatus,
  ProviderName,
  QuickPayOsState,
  ReconciliationException,
  ReconExceptionType,
  RoutingRule,
  SettlementStatus,
  WalletLedgerEntry,
} from './types.ts';

export const INITIAL_DEMO_WALLET_PAISE = 1_000_000; // ₹10,000.00
export const SEED_ANCHOR_TIME_ISO = '2026-12-01T18:00:00.000Z';

function createPrng(seed: number): () => number {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

const CUSTOMER_POOL = [
  'Aarav Mehta', 'Diya Sharma', 'Karan Nair', 'Neha Kulkarni', 'Rohan Kapoor',
  'Ishita Verma', 'Siddharth Rao', 'Ananya Patel', 'Vikram Joshi', 'Meera Iyer',
  'Aditya Deshmukh', 'Kavya Reddy', 'Nikhil Bansal', 'Sneha Agarwal', 'Arjun Menon',
  'Tanvi Chatterjee', 'Rahul Malhotra', 'Pooja Saxena', 'Pranav Bhatt', 'Riya Singh',
];

const PROVIDERS: ProviderName[] = ['PayU', 'Razorpay', 'PhonePe', 'Paytm', 'Cashfree', 'Pay10'];

const METHODS: PaymentMethod[] = [
  'UPI',
  'Credit Card',
  'Debit Card',
  'Net Banking',
  'Wallet',
];

const FAILURE_POOL = [
  'Simulated: Issuer risk decline (DEMO_U16)',
  'Simulated: UPI collect request expired',
  'Simulated: Insufficient customer test account balance',
  'Simulated: Gateway response timeout (DEMO_E504)',
  'Simulated: 3DS authentication cancelled by user',
];

export function generateSyntheticTransactions(count = 2200): DemoTransaction[] {
  const rand = createPrng(20261202);
  const anchorMs = new Date(SEED_ANCHOR_TIME_ISO).getTime();
  const txns: DemoTransaction[] = [];

  for (let i = 0; i < count; i++) {
    const daysAgo = Math.floor((i / count) * 90);
    const offsetMs =
      daysAgo * 86400000 + Math.floor(rand() * 82800000);
    const createdAt = new Date(anchorMs - offsetMs).toISOString();

    const pRoll = rand();
    const provider: ProviderName =
      pRoll < 0.24
        ? 'PayU'
        : pRoll < 0.46
          ? 'Razorpay'
          : pRoll < 0.64
            ? 'PhonePe'
            : pRoll < 0.78
              ? 'Paytm'
              : pRoll < 0.91
                ? 'Cashfree'
                : 'Pay10';

    const mRoll = rand();
    const method: PaymentMethod =
      mRoll < 0.56
        ? 'UPI'
        : mRoll < 0.74
          ? 'Credit Card'
          : mRoll < 0.86
            ? 'Debit Card'
            : mRoll < 0.94
              ? 'Net Banking'
              : 'Wallet';

    const sRoll = rand();
    const status: PaymentStatus =
      sRoll < 0.84
        ? 'Successful'
        : sRoll < 0.94
          ? 'Failed'
          : sRoll < 0.975
            ? 'Pending'
            : 'Processing';

    const baseRupees =
      method === 'UPI'
        ? 199 + Math.floor(rand() * 4400)
        : method === 'Credit Card'
          ? 1250 + Math.floor(rand() * 19500)
          : 499 + Math.floor(rand() * 9800);
    const amountPaise = baseRupees * 100;

    let settlementStatus: SettlementStatus = 'Not Applicable' as SettlementStatus;
    if (status === 'Successful') {
      if (daysAgo >= 2) settlementStatus = 'Settled';
      else if (daysAgo === 1) settlementStatus = 'Processing';
      else settlementStatus = 'Expected';
    } else if (status === 'Failed') {
      settlementStatus = 'Expected';
    } else {
      settlementStatus = 'Expected';
    }
    if (status === 'Successful' && i % 97 === 0) {
      settlementStatus = 'Exception';
    } else if (status === 'Successful' && i % 63 === 0) {
      settlementStatus = 'Delayed';
    }

    const seq = String(100001 + i);
    const txnid = `QP-SIM-${seq}`;
    const orderId = `ORD-ACME-${seq}`;
    const customerName = `${CUSTOMER_POOL[i % CUSTOMER_POOL.length]} (Demo)`;

    txns.push({
      id: `txn_${seq}`,
      txnid,
      orderId,
      idempotencyKey: `idem_seed_${seq}`,
      customerName,
      provider,
      method,
      amountPaise,
      currency: 'INR',
      status,
      settlementStatus: status === 'Successful' ? settlementStatus : 'Expected',
      fundingMode: 'provider_sim',
      refundedPaise: 0,
      failureReason: status === 'Failed' ? FAILURE_POOL[i % FAILURE_POOL.length] : '',
      description: `Acme Commerce Demo Order #${seq}`,
      routingStrategy: 'balanced_score',
      isSimulated: true,
      createdAt,
    });
  }

  return txns.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

export function createInitialOsState(): QuickPayOsState {
  const transactions = generateSyntheticTransactions(2200);
  const nowIso = SEED_ANCHOR_TIME_ISO;

  // Build consistent Settlement Batches from successful seeded transactions
  const settlements: DemoSettlementBatch[] = [];
  const statuses: SettlementStatus[] = [
    'Expected',
    'Processing',
    'Settled',
    'Settled',
    'Settled',
    'Settled',
    'Delayed',
    'Exception',
  ];

  for (let i = 0; i < 18; i++) {
    const provider = PROVIDERS[i % PROVIDERS.length];
    const sliceStart = i * 45;
    const batchTxns = transactions
      .slice(sliceStart, sliceStart + 45)
      .filter((t) => t.status === 'Successful');
    const grossPaise = batchTxns.reduce((acc, t) => acc + t.amountPaise, 0) || 12500000;
    const feesPaise = Math.round(grossPaise * 0.0165);
    const taxPaise = Math.round(feesPaise * 0.18);
    const adjustmentsPaise = i % 5 === 0 ? 50000 : 0;
    // Exact consistency invariant: Net = Gross - Fees - Tax - Adjustments
    const netSettlementPaise = grossPaise - feesPaise - taxPaise - adjustmentsPaise;
    const status = statuses[i % statuses.length];
    const dt = new Date(new Date(nowIso).getTime() - i * 86400000);
    const expectedDate = dt.toISOString().slice(0, 10);

    settlements.push({
      id: `stl_${i + 1}`,
      batchId: `BATCH-${provider.toUpperCase()}-${expectedDate.replace(/-/g, '')}-${i + 1}`,
      provider,
      grossPaise,
      feesPaise,
      taxPaise,
      adjustmentsPaise,
      netSettlementPaise,
      expectedDate,
      actualDate: status === 'Settled' ? expectedDate : null,
      status,
      txnCount: batchTxns.length,
      isSimulated: true,
    });
  }

  // Seed simulated refunds linked to real successful seeded transactions
  const successfulTxns = transactions.filter((t) => t.status === 'Successful');
  const refunds: DemoRefund[] = [];
  for (let i = 0; i < 14; i++) {
    const target = successfulTxns[i * 7];
    if (!target) continue;
    const refAmount =
      i % 2 === 0 ? target.amountPaise : Math.max(1000, Math.round(target.amountPaise * 0.4));
    target.refundedPaise = refAmount;
    refunds.push({
      id: `ref_${i + 1}`,
      refundRef: `QPREF-SIM-${101 + i}`,
      transactionId: target.id,
      txnid: target.txnid,
      provider: target.provider,
      fundingMode: 'provider_sim',
      amountPaise: refAmount,
      status: i === 0 ? 'Processing' : i === 5 ? 'Requested' : 'Successful',
      reason: i % 2 === 0 ? 'Customer cancelled demo order' : 'Partial item return (demo)',
      createdAt: target.createdAt,
    });
  }

  // Seed reconciliation exceptions covering all 5 required categories
  const exceptionTypes: ReconExceptionType[] = [
    'Amount mismatch',
    'Missing provider record',
    'Duplicate record',
    'Settlement mismatch',
    'Timing mismatch',
  ];
  const reconciliations: ReconciliationException[] = [];
  for (let i = 0; i < 15; i++) {
    const target = successfulTxns[i * 11 + 3];
    if (!target) continue;
    const exType = exceptionTypes[i % exceptionTypes.length];
    const diff =
      exType === 'Amount mismatch'
        ? 4500
        : exType === 'Settlement mismatch'
          ? -12000
          : exType === 'Missing provider record'
            ? target.amountPaise
            : exType === 'Duplicate record'
              ? -target.amountPaise
              : 0;

    reconciliations.push({
      id: `rec_${i + 1}`,
      exceptionRef: `EXC-ACME-${201 + i}`,
      transactionId: target.id,
      txnid: target.txnid,
      orderId: target.orderId,
      provider: target.provider,
      exceptionType: exType,
      expectedPaise: target.amountPaise,
      observedPaise: target.amountPaise - diff,
      differencePaise: diff,
      reviewStatus: i < 2 ? 'Under Review' : i === 14 ? 'Resolved' : 'Open',
      reviewerNote:
        i === 14 ? 'Verified provider timing cut-off in demo batch.' : '',
      resolutionHistory:
        i === 14
          ? [
              {
                actor: 'Demo Administrator',
                status: 'Resolved',
                note: 'Verified provider timing cut-off in demo batch.',
                timestamp: nowIso,
              },
            ]
          : [],
      createdAt: target.createdAt,
    });
  }

  // Seed disputes covering all statuses
  const disputeStatuses: DemoDispute['status'][] = [
    'Needs evidence',
    'Under review',
    'Submitted',
    'Won',
    'Lost',
  ];
  const disputeReasons = [
    'Product not received (Demo Chargeback)',
    'Unrecognized transaction (Demo)',
    'Duplicate processing claim (Demo)',
    'Subscription cancellation dispute (Demo)',
    'Credit not processed (Demo)',
  ];
  const disputes: DemoDispute[] = [];
  for (let i = 0; i < 10; i++) {
    const target = successfulTxns[i * 13 + 5];
    if (!target) continue;
    const st = disputeStatuses[i % disputeStatuses.length];
    disputes.push({
      id: `dsp_${i + 1}`,
      disputeRef: `DSP-DEMO-${501 + i}`,
      transactionId: target.id,
      txnid: target.txnid,
      provider: target.provider,
      amountPaise: target.amountPaise,
      reason: disputeReasons[i % disputeReasons.length],
      receivedDate: target.createdAt.slice(0, 10),
      responseDeadline: '2026-12-12',
      evidenceStatus:
        st === 'Needs evidence'
          ? 'Pending upload'
          : st === 'Under review' || st === 'Submitted'
            ? 'Uploaded (Demo)'
            : 'Accepted',
      status: st,
      notes: 'Synthetic dispute record for demo workflow testing only.',
    });
  }

  // Seed Routing Rules
  const routingRules: RoutingRule[] = [
    {
      id: 'rule_1',
      name: 'UPI Default — Lowest Latency Demo Rule',
      strategy: 'lowest_latency',
      method: 'UPI',
      minAmountPaise: 100,
      maxAmountPaise: 5000000,
      preferredProvider: 'PhonePe',
      fallbackProvider: 'PayU',
      priority: 1,
      isActive: true,
    },
    {
      id: 'rule_2',
      name: 'High-Ticket Cards (> ₹5,000) — Highest Success',
      strategy: 'highest_success',
      method: 'Credit Card',
      minAmountPaise: 500000,
      maxAmountPaise: 50000000,
      preferredProvider: 'Razorpay',
      fallbackProvider: 'PayU',
      priority: 2,
      isActive: true,
    },
    {
      id: 'rule_3',
      name: 'Balanced Cost & Conversion Fallback',
      strategy: 'balanced_score',
      method: 'ALL',
      minAmountPaise: 100,
      maxAmountPaise: 100000000,
      preferredProvider: 'Cashfree',
      fallbackProvider: 'Paytm',
      priority: 3,
      isActive: true,
    },
  ];

  // Seed fictional Merchant Intelligence profiles across all 6 required segments
  const merchantConfigs: Array<[string, MerchantSegment, number, ProviderName, number]> = [
    ['Acme Commerce (Default Workspace)', 'D2C', 185000000, 'PayU', 4],
    ['Kaveri Essentials Co. (Fictional)', 'D2C', 94000000, 'Razorpay', 3],
    ['BazaarGrid Retail India (Fictional)', 'E-commerce', 420000000, 'Cashfree', 5],
    ['NovaStack SaaS Tech (Fictional)', 'Startups', 56000000, 'PhonePe', 2],
    ['Sahyadri Capital NBFC (Fictional)', 'NBFCs', 680000000, 'PayU', 4],
    ['MetroMart Stores (Fictional)', 'Retail', 215000000, 'Paytm', 3],
    ['Apex Industrial Supply (Fictional)', 'Enterprise', 890000000, 'Razorpay', 6],
    ['Vayu Mobility Labs (Fictional)', 'Startups', 78000000, 'Cashfree', 3],
  ];
  const merchants: MerchantIntelProfile[] = merchantConfigs.map((m, idx) => ({
    id: `merch_${idx + 1}`,
    merchantName: m[0],
    segment: m[1],
    monthlyGmvPaise: m[2],
    currentProvider: m[3],
    paymentMethods: METHODS.slice(0, 3 + (idx % 3)),
    providerCount: m[4],
    status: idx === 7 ? 'Pilot' : idx === 5 ? 'Onboarding' : 'Active (Demo)',
    onboardingDate: `2026-0${(idx % 8) + 2}-15`,
    estimatedCommissionPaise: Math.round(m[2] * 0.0005), // 0.05% illustrative planning assumption
    reconExceptionsCount: idx === 0 ? reconciliations.filter((r) => r.reviewStatus !== 'Resolved').length : (idx % 4),
    accountOwner: idx % 2 === 0 ? 'Ananya Rao (Demo RM)' : 'Vikram Sen (Demo RM)',
  }));

  const initialLedger: WalletLedgerEntry[] = [
    {
      id: 'wl_seed_1',
      ledgerRef: 'WLT-SEED-0001',
      entryType: 'DEMO_CREDIT',
      amountPaise: INITIAL_DEMO_WALLET_PAISE,
      balanceBeforePaise: 0,
      balanceAfterPaise: INITIAL_DEMO_WALLET_PAISE,
      description: 'Initial Demo Wallet Seed Balance (Fictional INR)',
      relatedPaymentRef: 'SEED_INIT',
      idempotencyKey: 'seed_wallet_init_v1',
      status: 'COMPLETED',
      actor: 'System Seed',
      createdAt: nowIso,
    },
  ];

  const initialAuditLogs: AuditLogEvent[] = [
    {
      id: 'aud_seed_1',
      eventId: 'AUD-SEED-0001',
      eventType: 'DEMO_WORKSPACE_SEEDED',
      actor: 'System Seed',
      reference: 'ACME-IND-001',
      summary: 'Initialized Acme Commerce demo workspace with ₹10,000.00 demo INR wallet and 2,200 synthetic transactions.',
      beforeValue: '₹0.00',
      afterValue: '₹10,000.00',
      createdAt: nowIso,
    },
  ];

  return {
    workspace: {
      businessName: 'Acme Commerce',
      merchantId: 'ACME-IND-001',
      country: 'India',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      mode: 'DEMO',
      role: 'Demo Administrator',
    },
    wallet: {
      balancePaise: INITIAL_DEMO_WALLET_PAISE,
      merchantTestLedgerPaise: 0,
      totalCreditsPaise: INITIAL_DEMO_WALLET_PAISE,
      totalDebitsPaise: 0,
      totalRefundsPaise: 0,
      txCount: 1,
      updatedAt: nowIso,
    },
    walletLedger: initialLedger,
    transactions,
    refunds,
    settlements,
    reconciliations,
    reconSummary: {
      lastRunAt: nowIso,
      matchedCount: transactions.length - reconciliations.filter((r) => r.reviewStatus !== 'Resolved').length,
      unmatchedCount: reconciliations.filter((r) => r.reviewStatus !== 'Resolved').length,
      timeWindowMinutes: 30,
    },
    disputes,
    routingRules,
    routingHistory: [],
    merchants,
    auditLogs: initialAuditLogs,
    providerToggles: {
      PayU: { enabled: true, priority: 1 },
      Razorpay: { enabled: true, priority: 2 },
      PhonePe: { enabled: true, priority: 3 },
      Paytm: { enabled: true, priority: 4 },
      Cashfree: { enabled: true, priority: 5 },
      Pay10: { enabled: true, priority: 6 },
    },
  };
}
