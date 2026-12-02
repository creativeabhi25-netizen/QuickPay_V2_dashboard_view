import { createSandboxAdapter } from './mockAdapterFactory.ts';

/**
 * Cashfree Sandbox Demonstration Adapter.
 * Models low-cost UPI and domestic payment flows locally in sandbox mode.
 * Does NOT make real network calls or use live Cashfree credentials.
 */
export const cashfreeAdapter = createSandboxAdapter({
  code: 'cashfree',
  displayName: 'Cashfree (Sandbox Demo)',
  supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
  supportedCurrencies: ['INR'],
  baseLatencyMs: 195,
  refPrefix: 'cf',
});
