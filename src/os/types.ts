export type ProviderName =
  | 'PayU'
  | 'Razorpay'
  | 'PhonePe'
  | 'Paytm'
  | 'Cashfree'
  | 'Pay10';

export type PaymentMethod =
  | 'UPI'
  | 'Credit Card'
  | 'Debit Card'
  | 'Net Banking'
  | 'Wallet';

export type PaymentStatus = 'Successful' | 'Failed' | 'Pending' | 'Processing';

export type SettlementStatus =
  | 'Expected'
  | 'Processing'
  | 'Settled'
  | 'Delayed'
  | 'Exception';

export type WalletLedgerType =
  | 'DEMO_CREDIT'
  | 'DEMO_DEBIT'
  | 'DEMO_REFUND_CREDIT'
  | 'DEMO_RESET';

export type RoutingStrategy =
  | 'highest_success'
  | 'lowest_cost'
  | 'lowest_latency'
  | 'balanced_score'
  | 'fixed_priority';

export type FundingMode = 'wallet' | 'provider_sim';

export type TestScenarioMode =
  | 'auto'
  | 'successful'
  | 'failed'
  | 'pending'
  | 'duplicate_request'
  | 'insufficient_balance'
  | 'provider_timeout'
  | 'provider_unavailable';

export interface DemoUserSession {
  mode: 'local_demo' | 'firebase_google';
  uid: string | null;
  displayName: string;
  email: string;
  role: string;
  emailVerified: boolean;
}

export interface DemoWorkspaceMeta {
  businessName: string;
  merchantId: string;
  country: 'India';
  currency: 'INR';
  timezone: 'Asia/Kolkata';
  mode: 'DEMO';
  role: string;
}

export interface DemoWalletState {
  balancePaise: number;
  merchantTestLedgerPaise: number;
  totalCreditsPaise: number;
  totalDebitsPaise: number;
  totalRefundsPaise: number;
  txCount: number;
  updatedAt: string;
}

export interface WalletLedgerEntry {
  id: string;
  ledgerRef: string;
  entryType: WalletLedgerType;
  amountPaise: number;
  balanceBeforePaise: number;
  balanceAfterPaise: number;
  description: string;
  relatedPaymentRef: string;
  idempotencyKey: string;
  status: 'COMPLETED' | 'REJECTED';
  actor: string;
  createdAt: string;
}

export interface DemoTransaction {
  id: string;
  txnid: string;
  orderId: string;
  idempotencyKey: string;
  customerName: string;
  provider: ProviderName;
  method: PaymentMethod;
  amountPaise: number;
  currency: 'INR';
  status: PaymentStatus;
  settlementStatus: SettlementStatus;
  fundingMode: FundingMode;
  refundedPaise: number;
  failureReason: string;
  description: string;
  routingStrategy: string;
  isSimulated: true;
  createdAt: string;
}

export interface DemoRefund {
  id: string;
  refundRef: string;
  transactionId: string;
  txnid: string;
  provider: ProviderName;
  fundingMode: FundingMode;
  amountPaise: number;
  status: 'Requested' | 'Processing' | 'Successful' | 'Failed';
  reason: string;
  createdAt: string;
}

export interface DemoSettlementBatch {
  id: string;
  batchId: string;
  provider: ProviderName;
  grossPaise: number;
  feesPaise: number;
  taxPaise: number;
  adjustmentsPaise: number;
  netSettlementPaise: number;
  expectedDate: string;
  actualDate: string | null;
  status: SettlementStatus;
  txnCount: number;
  isSimulated: true;
}

export type ReconExceptionType =
  | 'Amount mismatch'
  | 'Missing provider record'
  | 'Duplicate record'
  | 'Settlement mismatch'
  | 'Timing mismatch';

export interface ReconciliationException {
  id: string;
  exceptionRef: string;
  transactionId: string;
  txnid: string;
  orderId: string;
  provider: ProviderName;
  exceptionType: ReconExceptionType;
  expectedPaise: number;
  observedPaise: number;
  differencePaise: number;
  reviewStatus: 'Open' | 'Under Review' | 'Resolved' | 'Escalated';
  reviewerNote: string;
  resolutionHistory: Array<{
    actor: string;
    status: string;
    note: string;
    timestamp: string;
  }>;
  createdAt: string;
}

export type DisputeStatus =
  | 'Needs evidence'
  | 'Under review'
  | 'Submitted'
  | 'Won'
  | 'Lost';

export interface DemoDispute {
  id: string;
  disputeRef: string;
  transactionId: string;
  txnid: string;
  provider: ProviderName;
  amountPaise: number;
  reason: string;
  receivedDate: string;
  responseDeadline: string;
  evidenceStatus: 'Pending upload' | 'Uploaded (Demo)' | 'Accepted' | 'Not required';
  status: DisputeStatus;
  notes: string;
}

export interface RoutingRule {
  id: string;
  name: string;
  strategy: RoutingStrategy;
  method: PaymentMethod | 'ALL';
  minAmountPaise: number;
  maxAmountPaise: number;
  preferredProvider: ProviderName;
  fallbackProvider: ProviderName;
  priority: number;
  isActive: boolean;
}

export interface RoutingRecommendationLog {
  id: string;
  method: PaymentMethod;
  amountPaise: number;
  strategy: RoutingStrategy;
  recommendedProvider: ProviderName;
  reason: string;
  benchmarkSuccessRate: number;
  illustrativeFeePct: number;
  latencyMs: number;
  alternatives: Array<{
    provider: ProviderName;
    score: number;
    successRate: number;
    feePct: number;
    latencyMs: number;
  }>;
  createdAt: string;
}

export type MerchantSegment =
  | 'D2C'
  | 'E-commerce'
  | 'Startups'
  | 'NBFCs'
  | 'Retail'
  | 'Enterprise';

export interface MerchantIntelProfile {
  id: string;
  merchantName: string;
  segment: MerchantSegment;
  monthlyGmvPaise: number;
  currentProvider: ProviderName;
  paymentMethods: PaymentMethod[];
  providerCount: number;
  status: 'Active (Demo)' | 'Onboarding' | 'Pilot';
  onboardingDate: string;
  estimatedCommissionPaise: number;
  reconExceptionsCount: number;
  accountOwner: string;
}

export interface AuditLogEvent {
  id: string;
  eventId: string;
  eventType: string;
  actor: string;
  reference: string;
  summary: string;
  beforeValue?: string;
  afterValue?: string;
  createdAt: string;
}

export interface QuickPayOsState {
  workspace: DemoWorkspaceMeta;
  wallet: DemoWalletState;
  walletLedger: WalletLedgerEntry[];
  transactions: DemoTransaction[];
  refunds: DemoRefund[];
  settlements: DemoSettlementBatch[];
  reconciliations: ReconciliationException[];
  reconSummary: {
    lastRunAt: string | null;
    matchedCount: number;
    unmatchedCount: number;
    timeWindowMinutes: number;
  };
  disputes: DemoDispute[];
  routingRules: RoutingRule[];
  routingHistory: RoutingRecommendationLog[];
  merchants: MerchantIntelProfile[];
  auditLogs: AuditLogEvent[];
  providerToggles: Record<ProviderName, { enabled: boolean; priority: number }>;
}
