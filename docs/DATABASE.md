# QUICKPAY Relational Database Schema

Migrations are managed idempotently in `src/server/db/migrations.ts` and tracked in `schema_migrations`.

## Entity Overview

| Table | Purpose | Key Constraints |
| :--- | :--- | :--- |
| `users` | Platform & merchant user accounts | `email UNIQUE`, `status CHECK` |
| `organisations` | Top-level corporate entities | `slug UNIQUE` |
| `merchants` | Isolated merchant workspaces | `organisation_id FK`, `merchant_code UNIQUE` |
| `roles` | 5 RBAC roles (`super_admin`, `ops_admin`, `merchant_admin`, `merchant_analyst`, `developer`) | `code UNIQUE` |
| `permissions` & `role_permissions` | Granular permission mapping | Composite PK `(role_id, permission_id)` |
| `merchant_users` | Tenant membership & role assignment | `UNIQUE (merchant_id, user_id)` |
| `payment_providers` | Registered PSP adapter catalog (`payu`, `razorpay`, `cashfree`, `stripe`) | `code UNIQUE` |
| `provider_configurations` | Per-merchant adapter enablement, priority, health, fee bps | `UNIQUE (merchant_id, provider_code)` |
| `routing_rules` | Deterministic routing policies & fallbacks | `max_amount_minor >= min_amount_minor` |
| `payment_intents` | Idempotent payment requests + serialized routing trace | `UNIQUE (merchant_id, idempotency_key)` |
| `payment_attempts` | Individual adapter attempts (including failovers) | `payment_intent_id FK` |
| `transactions` | Canonical transaction ledger | `payment_intent_id UNIQUE FK` |
| `refunds` | Partial and full refund records | `transaction_id FK`, `amount_minor > 0` |
| `settlements` | Provider settlement batch records | `settlement_ref UNIQUE` |
| `reconciliation_records` | Expected vs settled variance ledger | `transaction_id FK`, `settlement_id FK` |
| `webhook_events` | Outbound & inbound signed webhook delivery log | `merchant_id FK` |
| `api_keys` | SHA-256 hashed sandbox API keys | `key_hash UNIQUE` |
| `audit_logs` | Immutable actor/entity action trail | Indexed by `(merchant_id, created_at)` |
| `sessions` | Server-side hashed Bearer sessions with expiry | `user_id FK` |
| `early_access_requests`, `contact_inquiries`, `support_tickets` | Onboarding & support workflows | Validated via Zod |
