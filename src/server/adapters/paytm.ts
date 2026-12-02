import { createSandboxAdapter } from './mockAdapterFactory.ts';

export const paytmAdapter = createSandboxAdapter({
  code: 'paytm',
  displayName: 'Paytm',
  supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
  supportedCurrencies: ['INR'],
  baseLatencyMs: 205,
  refPrefix: 'pyt',
});
