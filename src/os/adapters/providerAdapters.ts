import type {
  DemoRefund,
  DemoSettlementBatch,
  DemoTransaction,
  PaymentMethod,
  PaymentStatus,
  ProviderName,
} from '../types.ts';

export interface ProviderQuery {
  status?: PaymentStatus | 'ALL';
  method?: PaymentMethod | 'ALL';
  limit?: number;
}

export interface SandboxApiSpec {
  docsUrl: string;
  sandboxEndpoint: string;
  authMechanism: string;
  requiredHeadersOrHash: string;
  envVars: string[];
  notes: string;
}

export interface ProviderHealthMetrics {
  provider: ProviderName;
  connectionStatus: 'MOCK PROVIDER / SIMULATED';
  healthIndicator: 'Healthy (Simulated)' | 'Degraded (Simulated)';
  benchmarkSuccessRate: number;
  avgLatencyMs: number;
  illustrativeFeePct: number;
  supportedMethods: PaymentMethod[];
  benchmarkNote: string;
  sandboxSpec: SandboxApiSpec;
}

export interface MockProviderAdapter {
  provider: ProviderName;
  fetchTransactions(query: ProviderQuery, dataset: DemoTransaction[]): DemoTransaction[];
  fetchTransaction(reference: string, dataset: DemoTransaction[]): DemoTransaction | null;
  fetchSettlements(
    query: { status?: string },
    dataset: DemoSettlementBatch[]
  ): DemoSettlementBatch[];
  fetchRefundStatus(reference: string, dataset: DemoRefund[]): DemoRefund | null;
  getHealth(): ProviderHealthMetrics;
  mapProviderStatus(payload: Record<string, unknown>): PaymentStatus;
  mapProviderTransaction(payload: Record<string, unknown>): {
    externalRef: string;
    status: PaymentStatus;
    amountPaise: number;
    method: PaymentMethod;
  };
}

const BENCHMARKS: Record<
  ProviderName,
  Omit<ProviderHealthMetrics, 'provider' | 'connectionStatus'>
> = {
  PayU: {
    healthIndicator: 'Healthy (Simulated)',
    benchmarkSuccessRate: 97.6,
    avgLatencyMs: 240,
    illustrativeFeePct: 1.75,
    supportedMethods: ['UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Wallet'],
    benchmarkNote: 'Illustrative benchmark only — simulated local PayU mock adapter.',
    sandboxSpec: {
      docsUrl: 'https://docs.payu.in/',
      sandboxEndpoint: 'https://test.payu.in/_payment (verify: https://test.payu.in/v3/transaction)',
      authMechanism: 'Server-side SHA-512 Request & Reverse Hash Verification',
      requiredHeadersOrHash:
        'sha512(key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT)',
      envVars: ['PAYU_KEY', 'PAYU_SALT', 'PAYU_BASE_URL'],
      notes: 'Salt must remain server-side only. Test NetBanking user/pass: payu/payu, OTP: 123456; Test VPA: anything@payu.',
    },
  },
  Razorpay: {
    healthIndicator: 'Healthy (Simulated)',
    benchmarkSuccessRate: 98.1,
    avgLatencyMs: 215,
    illustrativeFeePct: 1.85,
    supportedMethods: ['UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Wallet'],
    benchmarkNote: 'Illustrative benchmark only — simulated local Razorpay mock adapter.',
    sandboxSpec: {
      docsUrl: 'https://razorpay.com/docs/payments/dashboard/account-settings/api-keys',
      sandboxEndpoint: 'https://api.razorpay.com/v1/orders (Test Mode keys rzp_test_*)',
      authMechanism: 'HTTP Basic Authentication (Key ID : Key Secret)',
      requiredHeadersOrHash:
        'Authorization: Basic base64(RAZORPAY_KEY_ID:RAZORPAY_KEY_SECRET) + HMAC-SHA256 webhook signature',
      envVars: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'],
      notes: 'Key ID starts with rzp_test_ in Test Mode (no KYC needed); Key Secret is shown once and must stay server-side.',
    },
  },
  PhonePe: {
    healthIndicator: 'Healthy (Simulated)',
    benchmarkSuccessRate: 98.4,
    avgLatencyMs: 175,
    illustrativeFeePct: 1.45,
    supportedMethods: ['UPI', 'Wallet', 'Debit Card'],
    benchmarkNote: 'Illustrative benchmark only — simulated local PhonePe UPI mock adapter.',
    sandboxSpec: {
      docsUrl: 'https://developer.phonepe.com/',
      sandboxEndpoint: 'https://api-preprod.phonepe.com/apis/pg-sandbox/pg/v1/pay',
      authMechanism: 'X-VERIFY SHA-256 Checksum Header (Base64 Payload + Endpoint + Salt)',
      requiredHeadersOrHash: 'X-VERIFY: sha256(base64Payload + "/pg/v1/pay" + saltKey) + "###" + saltIndex',
      envVars: ['PHONEPE_MERCHANT_ID', 'PHONEPE_SALT_KEY', 'PHONEPE_SALT_INDEX'],
      notes: 'Simulated adapter reference only; zero live requests sent.',
    },
  },
  Paytm: {
    healthIndicator: 'Healthy (Simulated)',
    benchmarkSuccessRate: 96.9,
    avgLatencyMs: 230,
    illustrativeFeePct: 1.65,
    supportedMethods: ['UPI', 'Wallet', 'Net Banking', 'Debit Card', 'Credit Card'],
    benchmarkNote: 'Illustrative benchmark only — simulated local Paytm mock adapter.',
    sandboxSpec: {
      docsUrl: 'https://business.paytm.com/docs/',
      sandboxEndpoint: 'https://securegw-stage.paytm.in/theia/api/v1/initiateTransaction',
      authMechanism: 'Server-side Paytm Checksum Signature (AES-128-CBC / HMAC)',
      requiredHeadersOrHash: 'body + head.signature generated server-side with Merchant Key',
      envVars: ['PAYTM_MID', 'PAYTM_MERCHANT_KEY'],
      notes: 'Simulated adapter reference only; zero live requests sent.',
    },
  },
  Cashfree: {
    healthIndicator: 'Healthy (Simulated)',
    benchmarkSuccessRate: 97.8,
    avgLatencyMs: 195,
    illustrativeFeePct: 1.6,
    supportedMethods: ['UPI', 'Credit Card', 'Debit Card', 'Net Banking', 'Wallet'],
    benchmarkNote: 'Illustrative benchmark only — simulated local Cashfree mock adapter.',
    sandboxSpec: {
      docsUrl: 'https://www.cashfree.com/docs/api-reference/authentication',
      sandboxEndpoint: 'https://sandbox.cashfree.com/pg/orders',
      authMechanism: 'Sandbox Client ID & Secret Headers + API Version Header',
      requiredHeadersOrHash:
        'Content-Type: application/json | x-client-id | x-client-secret | x-api-version: 2025-01-01',
      envVars: ['CASHFREE_CLIENT_ID', 'CASHFREE_CLIENT_SECRET', 'CASHFREE_API_VERSION'],
      notes: 'Keep x-client-secret strictly server-side; never mix production keys with sandbox.cashfree.com.',
    },
  },
  Pay10: {
    healthIndicator: 'Degraded (Simulated)',
    benchmarkSuccessRate: 94.8,
    avgLatencyMs: 310,
    illustrativeFeePct: 1.4,
    supportedMethods: ['UPI', 'Net Banking', 'Wallet'],
    benchmarkNote: 'Illustrative benchmark only — simulated local Pay10 mock adapter.',
    sandboxSpec: {
      docsUrl: 'https://docs.pay10.example/',
      sandboxEndpoint: 'Simulated local aggregator endpoint only',
      authMechanism: 'HMAC-SHA256 Signed Request Header (Simulated)',
      requiredHeadersOrHash: 'X-Merchant-Id + X-Signature (server-side secret)',
      envVars: ['PAY10_MERCHANT_ID', 'PAY10_SECRET_KEY'],
      notes: 'Simulated mock adapter for multi-provider fallback demonstrations.',
    },
  },
};

function createMockAdapter(provider: ProviderName): MockProviderAdapter {
  const bench = BENCHMARKS[provider];
  return {
    provider,
    fetchTransactions(query, dataset) {
      let rows = dataset.filter((t) => t.provider === provider);
      if (query.status && query.status !== 'ALL') {
        rows = rows.filter((t) => t.status === query.status);
      }
      if (query.method && query.method !== 'ALL') {
        rows = rows.filter((t) => t.method === query.method);
      }
      return rows.slice(0, query.limit ?? 50);
    },
    fetchTransaction(reference, dataset) {
      return (
        dataset.find(
          (t) =>
            t.provider === provider &&
            (t.txnid === reference || t.orderId === reference || t.id === reference)
        ) ?? null
      );
    },
    fetchSettlements(query, dataset) {
      let rows = dataset.filter((s) => s.provider === provider);
      if (query.status && query.status !== 'ALL') {
        rows = rows.filter((s) => s.status === query.status);
      }
      return rows;
    },
    fetchRefundStatus(reference, dataset) {
      return (
        dataset.find(
          (r) =>
            r.provider === provider &&
            (r.refundRef === reference || r.txnid === reference)
        ) ?? null
      );
    },
    getHealth() {
      return {
        provider,
        connectionStatus: 'MOCK PROVIDER / SIMULATED',
        ...bench,
      };
    },
    mapProviderStatus(payload) {
      const raw = String(payload.status ?? '').toLowerCase();
      if (['success', 'captured', 'completed', 'successful'].includes(raw)) return 'Successful';
      if (['failed', 'error', 'declined', 'failure'].includes(raw)) return 'Failed';
      if (['processing', 'initiated'].includes(raw)) return 'Processing';
      return 'Pending';
    },
    mapProviderTransaction(payload) {
      const status = this.mapProviderStatus(payload);
      const rawMethod = String(payload.method ?? 'UPI');
      const allowed: PaymentMethod[] = [
        'UPI',
        'Credit Card',
        'Debit Card',
        'Net Banking',
        'Wallet',
      ];
      const method = allowed.includes(rawMethod as PaymentMethod)
        ? (rawMethod as PaymentMethod)
        : 'UPI';
      return {
        externalRef: String(payload.externalRef ?? payload.txnid ?? `SIM-${provider}-REF`),
        status,
        amountPaise: Math.max(0, Math.round(Number(payload.amountPaise ?? 0))),
        method,
      };
    },
  };
}

export const MOCK_PROVIDER_ADAPTERS: Record<ProviderName, MockProviderAdapter> = {
  PayU: createMockAdapter('PayU'),
  Razorpay: createMockAdapter('Razorpay'),
  PhonePe: createMockAdapter('PhonePe'),
  Paytm: createMockAdapter('Paytm'),
  Cashfree: createMockAdapter('Cashfree'),
  Pay10: createMockAdapter('Pay10'),
};

export const ALL_PROVIDERS: ProviderName[] = [
  'PayU',
  'Razorpay',
  'PhonePe',
  'Paytm',
  'Cashfree',
  'Pay10',
];
