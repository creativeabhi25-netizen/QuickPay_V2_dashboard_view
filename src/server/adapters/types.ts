import type { PaymentMethod, ProviderCode, ProviderHealthStatus } from '../../shared/types.ts';

export interface SandboxAuthorizeRequest {
  paymentIntentId: string;
  amountMinor: number;
  currency: string;
  paymentMethod: PaymentMethod;
  customerRef: string;
  orderRef: string;
  providerHealth: ProviderHealthStatus;
  simulateOutcome?: 'auto' | 'succeed' | 'fail' | 'timeout';
}

export interface SandboxAuthorizeResponse {
  succeeded: boolean;
  providerRef: string;
  providerTxnId: string;
  latencyMs: number;
  errorCode: string | null;
  errorMessage: string | null;
  rawSimulatedPayload: Record<string, unknown>;
}

export interface SandboxRefundRequest {
  transactionId: string;
  providerTxnId: string;
  amountMinor: number;
  currency: string;
  reason: string;
}

export interface SandboxRefundResponse {
  succeeded: boolean;
  providerRefundId: string;
  errorCode: string | null;
  errorMessage: string | null;
}

export interface PaymentProviderAdapter {
  readonly code: ProviderCode;
  readonly displayName: string;
  readonly supportedMethods: PaymentMethod[];
  readonly supportedCurrencies: string[];
  readonly isSandboxDemo: true;
  authorizeSandboxPayment(req: SandboxAuthorizeRequest): SandboxAuthorizeResponse;
  refundSandboxPayment(req: SandboxRefundRequest): SandboxRefundResponse;
}
