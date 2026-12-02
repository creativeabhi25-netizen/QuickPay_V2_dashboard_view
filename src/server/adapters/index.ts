import type { ProviderCode } from '../../shared/types.ts';
import { cashfreeAdapter } from './cashfree.ts';
import { createSandboxAdapter } from './mockAdapterFactory.ts';
import { paytmAdapter } from './paytm.ts';
import { payuAdapter } from './payu.ts';
import { razorpayAdapter } from './razorpay.ts';
import { stripeAdapter } from './stripe.ts';
import type { PaymentProviderAdapter } from './types.ts';

const ADAPTER_REGISTRY: Record<string, PaymentProviderAdapter> = {
  razorpay: razorpayAdapter,
  payu: payuAdapter,
  cashfree: cashfreeAdapter,
  paytm: paytmAdapter,
  stripe: stripeAdapter,
};

export function getProviderAdapter(code: ProviderCode): PaymentProviderAdapter {
  const existing = ADAPTER_REGISTRY[code];
  if (existing) {
    return existing;
  }
  // Custom providers added by administrators operate through the standard sandbox adapter interface
  const dynamicAdapter = createSandboxAdapter({
    code,
    displayName: code.toUpperCase(),
    supportedMethods: ['upi', 'card', 'netbanking', 'wallet'],
    supportedCurrencies: ['INR', 'USD'],
    baseLatencyMs: 220,
    refPrefix: code.slice(0, 3).toLowerCase() || 'cst',
  });
  ADAPTER_REGISTRY[code] = dynamicAdapter;
  return dynamicAdapter;
}

export function listRegisteredAdapters(): PaymentProviderAdapter[] {
  return Object.values(ADAPTER_REGISTRY);
}
