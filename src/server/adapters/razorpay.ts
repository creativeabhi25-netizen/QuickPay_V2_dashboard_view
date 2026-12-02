import { createSandboxAdapter } from './mockAdapterFactory.ts';

/**
 * Razorpay Sandbox Demonstration Adapter.
 * Models payment authorization and refund workflows locally in sandbox mode.
 * Does NOT make real network calls or use live Razorpay credentials.
 */
export const razorpayAdapter = createSandboxAdapter({
  code: 'razorpay',
  displayName: 'Razorpay (Sandbox Demo)',
  supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
  supportedCurrencies: ['INR', 'USD'],
  baseLatencyMs: 210,
  refPrefix: 'rzp',
});
