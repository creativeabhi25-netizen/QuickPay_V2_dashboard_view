import { createSandboxAdapter } from './mockAdapterFactory.ts';

/**
 * PayU Sandbox Demonstration Adapter.
 * Models enterprise gateway authorization and refund workflows locally in sandbox mode.
 * Does NOT make real network calls or use live PayU credentials.
 */
export const payuAdapter = createSandboxAdapter({
  code: 'payu',
  displayName: 'PayU (Sandbox Demo)',
  supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
  supportedCurrencies: ['INR'],
  baseLatencyMs: 245,
  refPrefix: 'payu',
});
