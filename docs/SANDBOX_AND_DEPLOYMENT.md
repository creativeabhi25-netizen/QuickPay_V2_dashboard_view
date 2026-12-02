# Sandbox Testing & Deployment Guide

## 1. Sandbox Testing Guide

1. Visit `/login` in the QUICKPAY web application.
2. Either:
   - Open **Create Sandbox** to register a brand-new isolated merchant workspace, or
   - Open **Demo Roles** to claim one of the seeded accounts (`Verve Retail D2C`, `Meridian FinServe NBFC`, `Platform Super Admin`, or `Operations Admin`) by choosing a password once.
3. **Test Routing & Failover**:
   - In **Routing & Rules**, run the **Simulate Routing Decision (Dry Run)** for `UPI` vs `Card` and inspect why each adapter is selected or excluded.
   - Click **New Payment** in the console header, enable *"Simulate Attempt #1 failure"*, and observe Attempt #1 failing and Attempt #2 succeeding on the fallback adapter.
   - Re-submit with the same Idempotency Key to observe `Idempotent Replay` without duplicate records.
4. **Test Refunds, Settlements & Webhooks**:
   - Initiate a partial refund in **Refunds**, run a settlement batch in **Settlements**, and inspect **Reconciliation**.
   - In **Webhooks**, trigger an inbound signed event and verify its `t=...,v1=...` signature header.

## 2. Production Build & Deployment

```bash
npm install
npm run lint
npm test
npm run build
NODE_ENV=production npm start
```

### Environment Variables
- `PORT=3000`
- `DATABASE_PATH=./data/quickpay.db` (mount persistent disk volume in production)
- `PLATFORM_ADMIN_PASSCODE` (set via Secrets manager before deploying)
- `WEBHOOK_SIGNING_SECRET` (optional default signing secret)

## 3. Known Limitations & Future Roadmap

- **Sandbox Adapters Only**: PayU, Razorpay, Cashfree, and Stripe adapters simulate authorization and refund responses locally. Live connectivity requires official merchant onboarding, commercial agreements, and provider API credentials.
- **SQLite Persistence**: Appropriate for single-instance deployment and evaluation; migrate `src/server/db/client.ts` to PostgreSQL (Cloud SQL / RDS) for horizontally scaled multi-instance production.
- **In-Memory Rate Limiter**: Replace with Redis-backed rate limiting when running multiple server replicas.
