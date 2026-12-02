# QUICKPAY Architecture & Security Documentation

## 1. High-Level System Architecture

```text
Merchant Systems (Checkout / ERP / Billing)
        │  HTTPS + Bearer / API Key + Idempotency Key
        ▼
QUICKPAY Express API Layer (src/server/app.ts)
  ├── Rate Limiting & Security Headers
  ├── Authentication & 5-Role RBAC (src/server/auth/)
  ├── Tenant Isolation Boundary (resolveScopedMerchantId)
  └── Orchestration Core (src/server/services/)
        ├── Deterministic Routing Engine (routingEngine.ts)
        ├── Payment Lifecycle & Idempotency (paymentService.ts)
        ├── HMAC-SHA256 Webhook Engine (webhookService.ts)
        └── Audit Logger (auditService.ts)
        │
        ▼
Modular Provider Adapter Interface (src/server/adapters/)
  ├── Razorpay Sandbox Adapter
  ├── PayU Sandbox Adapter
  ├── Cashfree Sandbox Adapter
  └── Stripe Sandbox Adapter
        │
        ▼
Relational SQLite Persistence (node:sqlite · data/quickpay.db)
```

## 2. Database Choice Note

The platform requested PostgreSQL when supported by the environment, or an equivalent relational database with full data integrity documented clearly. Because this runtime environment provides Node.js `v22.23.5` without a local PostgreSQL server, QUICKPAY uses Node's native `node:sqlite` (`DatabaseSync`) engine with:
- `PRAGMA foreign_keys = ON`
- `PRAGMA journal_mode = WAL`
- Strict `CHECK` constraints, `UNIQUE` composite keys (`merchant_id, idempotency_key`), and B-tree indexes
- Parameterized prepared statements across every query

All SQL uses standard ANSI-compatible relational modeling, making future migration to Cloud SQL / PostgreSQL straightforward.

## 3. Security Architecture

- **Password Storage**: `crypto.scryptSync` with per-user 16-byte random salts and `crypto.timingSafeEqual`.
- **No Hardcoded Passwords**: Seeded demo accounts start in `pending_claim` state with `password_hash = NULL` and are claimed once on first use via `/api/auth/claim-account` (or `PLATFORM_ADMIN_PASSCODE` environment secret for platform administrators).
- **Session Handling**: 32-byte random Bearer tokens SHA-256 hashed at rest in `sessions`; held strictly in React client memory (never `localStorage` or `sessionStorage`).
- **Tenant Isolation**: Every `/api/merchant/*` route derives `merchantId` from the authenticated user session. Merchant users attempting to override `?merchantId=` receive `403 Forbidden`.
- **PCI Boundary**: Raw card numbers (PAN), CVV, and authentication data are never accepted, stored, or logged. Live integrations will use provider-hosted checkout interfaces.
- **Webhook Security**: Signed with `t=<unix>,v1=<hmac_sha256>` using `crypto.timingSafeEqual` and a 300-second replay window; outbound URLs block private/loopback/metadata IP ranges against SSRF.
