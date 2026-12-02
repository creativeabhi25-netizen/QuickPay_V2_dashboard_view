# QUICKPAY REST API Reference

All protected routes require `Authorization: Bearer <token>`.

## Public Routes
- `GET /api/health` — Service health & sandbox status.
- `GET /api/public/providers` — Registered sandbox adapter definitions.
- `POST /api/public/early-access` — Submit early access onboarding request.
- `POST /api/public/contact` — Submit general or technical inquiry.

## Authentication Routes
- `GET /api/auth/setup-status` — Inspect sandbox demo account claim status.
- `POST /api/auth/claim-account` — One-time password activation for unclaimed demo/admin accounts.
- `POST /api/auth/register` — Self-register an isolated merchant sandbox tenant.
- `POST /api/auth/login` — Authenticate and receive a Bearer token.
- `GET /api/auth/me` — Retrieve authenticated user profile and permissions.
- `POST /api/auth/logout` — Revoke current session token.

## Merchant Console Routes (`/api/merchant/*`)
- `GET /api/merchant/overview` — KPIs, daily trends, provider metrics, recent transactions.
- `GET /api/merchant/transactions` & `GET /api/merchant/transactions/:id` — Filtered ledger & full routing trace.
- `POST /api/merchant/payments` — Execute idempotent sandbox payment workflow (`payments:write`).
- `GET /api/merchant/providers` & `PATCH /api/merchant/providers/:code` — Adapter config (`routing:write`).
- `GET|POST /api/merchant/routing-rules`, `PATCH|DELETE /api/merchant/routing-rules/:id` — Manage deterministic rules.
- `POST /api/merchant/routing-rules/simulate` — Dry-run routing evaluation without charging.
- `GET|POST /api/merchant/refunds` — Inspect and initiate partial/full sandbox refunds (`refunds:write`).
- `GET /api/merchant/settlements` & `POST /api/merchant/settlements/run` — View & simulate settlement batches.
- `GET /api/merchant/reconciliation` — View transaction-to-settlement variance records.
- `GET /api/merchant/reports/export?format=csv|json` — Download formula-safe CSV or JSON reports.
- `GET /api/merchant/webhooks`, `PATCH /api/merchant/webhooks/config`, `POST /api/merchant/webhooks/simulate-inbound`, `POST /api/merchant/webhooks/verify`.
- `GET|POST /api/merchant/api-keys` & `DELETE /api/merchant/api-keys/:id` — Manage sandbox API keys.
- `GET|POST /api/merchant/team`, `GET|PATCH /api/merchant/profile`, `GET|POST /api/merchant/support`.

## Platform Admin Routes (`/api/admin/*`, `super_admin` & `ops_admin` only)
- `GET /api/admin/overview` — Aggregate multi-tenant operational metrics.
- `GET|POST /api/admin/merchants` & `PATCH /api/admin/merchants/:id` — Onboard and manage merchant status.
- `GET /api/admin/transactions` — Cross-tenant transaction monitor.
- `GET /api/admin/users` & `PATCH /api/admin/users/:id` — User & role oversight (`super_admin` for mutations).
- `GET /api/admin/audit-logs` & `GET /api/admin/early-access`.
