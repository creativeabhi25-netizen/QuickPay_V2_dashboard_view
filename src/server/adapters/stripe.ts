import { createSandboxAdapter } from './mockAdapterFactory.ts';

/**
 * Stripe Sandbox Demonstration Adapter.
 * Models global card and wallet payment intent flows locally in sandbox mode.
 * Does NOT make real network calls or use live Stripe credentials.
 */
export const stripeAdapter = createSandboxAdapter({
  code: 'stripe',
  displayName: 'Stripe (Sandbox Demo)',
  supportedMethods: ['card', 'wallet'],
  supportedCurrencies: ['USD', 'EUR', 'GBP', 'INR'],
  baseLatencyMs: 180,
  refPrefix: 'strp',
});
