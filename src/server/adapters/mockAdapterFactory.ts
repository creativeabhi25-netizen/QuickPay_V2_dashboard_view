import crypto from 'node:crypto';
import type { PaymentMethod, ProviderCode } from '../../shared/types.ts';
import type {
  PaymentProviderAdapter,
  SandboxAuthorizeRequest,
  SandboxAuthorizeResponse,
  SandboxRefundRequest,
  SandboxRefundResponse,
} from './types.ts';

export function createSandboxAdapter(config: {
  code: ProviderCode;
  displayName: string;
  supportedMethods: PaymentMethod[];
  supportedCurrencies: string[];
  baseLatencyMs: number;
  refPrefix: string;
}): PaymentProviderAdapter {
  return {
    code: config.code,
    displayName: config.displayName,
    supportedMethods: config.supportedMethods,
    supportedCurrencies: config.supportedCurrencies,
    isSandboxDemo: true,

    authorizeSandboxPayment(req: SandboxAuthorizeRequest): SandboxAuthorizeResponse {
      const token = crypto.randomBytes(6).toString('hex');
      const providerRef = `${config.refPrefix}_sbx_${token}`;
      const providerTxnId = `${config.code}_txn_${token}`;

      const methodSupported = config.supportedMethods.includes(req.paymentMethod);
      const currencySupported = config.supportedCurrencies.includes(req.currency.toUpperCase());

      if (!methodSupported || !currencySupported) {
        return {
          succeeded: false,
          providerRef,
          providerTxnId,
          latencyMs: 45,
          errorCode: 'UNSUPPORTED_INSTRUMENT',
          errorMessage: `${config.displayName} sandbox adapter does not support ${req.paymentMethod}/${req.currency}.`,
          rawSimulatedPayload: {
            sandboxAdapterDemo: true,
            provider: config.code,
            status: 'rejected',
            reason: 'UNSUPPORTED_INSTRUMENT',
          },
        };
      }

      if (req.providerHealth === 'down') {
        return {
          succeeded: false,
          providerRef,
          providerTxnId,
          latencyMs: 950,
          errorCode: 'PROVIDER_UNAVAILABLE',
          errorMessage: `${config.displayName} sandbox adapter is marked down in configuration.`,
          rawSimulatedPayload: {
            sandboxAdapterDemo: true,
            provider: config.code,
            status: 'unavailable',
          },
        };
      }

      const forceFail =
        req.simulateOutcome === 'fail' ||
        req.customerRef.toUpperCase().includes('SIMULATE_FAIL');
      const forceTimeout =
        req.simulateOutcome === 'timeout' ||
        req.customerRef.toUpperCase().includes('SIMULATE_TIMEOUT');

      const latencyMs =
        req.providerHealth === 'degraded' ? config.baseLatencyMs + 340 : config.baseLatencyMs;

      if (forceTimeout) {
        return {
          succeeded: false,
          providerRef,
          providerTxnId,
          latencyMs: latencyMs + 1400,
          errorCode: 'GATEWAY_TIMEOUT',
          errorMessage: `Simulated gateway timeout from ${config.displayName} sandbox adapter.`,
          rawSimulatedPayload: {
            sandboxAdapterDemo: true,
            provider: config.code,
            status: 'timeout',
          },
        };
      }

      if (forceFail) {
        return {
          succeeded: false,
          providerRef,
          providerTxnId,
          latencyMs,
          errorCode: 'ISSUER_DECLINED',
          errorMessage: `Simulated authorization decline from ${config.displayName} sandbox adapter.`,
          rawSimulatedPayload: {
            sandboxAdapterDemo: true,
            provider: config.code,
            status: 'declined',
          },
        };
      }

      return {
        succeeded: true,
        providerRef,
        providerTxnId,
        latencyMs,
        errorCode: null,
        errorMessage: null,
        rawSimulatedPayload: {
          sandboxAdapterDemo: true,
          provider: config.code,
          status: 'captured',
          providerTxnId,
          orderRef: req.orderRef,
          amountMinor: req.amountMinor,
          currency: req.currency,
          note: 'Simulated sandbox response only. No live PSP connection.',
        },
      };
    },

    refundSandboxPayment(req: SandboxRefundRequest): SandboxRefundResponse {
      const token = crypto.randomBytes(5).toString('hex');
      if (req.reason.toUpperCase().includes('SIMULATE_REFUND_FAIL')) {
        return {
          succeeded: false,
          providerRefundId: `${config.code}_rfnd_fail_${token}`,
          errorCode: 'REFUND_REJECTED',
          errorMessage: `Simulated refund rejection from ${config.displayName} sandbox adapter.`,
        };
      }
      return {
        succeeded: true,
        providerRefundId: `${config.code}_rfnd_${token}`,
        errorCode: null,
        errorMessage: null,
      };
    },
  };
}
