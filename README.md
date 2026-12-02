# QUICKPAY — Merchant Payment Operating System

**Tagline:** *Intelligent Payments. Effortlessly.*  
**Operating Mode:** **DEMO / SANDBOX MODE ONLY** (Fictional INR Test Money — Zero Real Payments)

---

## 1. Local Setup & Running

```bash
npm install
cp .env.example .env.local
npm run dev
```

Open `http://localhost:3000`.

### Available Scripts
- `npm run dev` — Starts the Express + Vite server on port `3000`
- `npm run build` — Builds the production Vite client bundle (`dist/`)
- `npm run lint` — Runs `tsc --noEmit` strict TypeScript validation
- `npm test` — Runs the Vitest automated test suite (`tests/acceptance12.test.ts`, `tests/phase1.test.ts`, `tests/quickpay.test.ts`)

---

## 2. Demo Workspace & Test Money Wallet Rules

- Default Demo Workspace: **Acme Commerce** (`ACME-IND-001`, India, `INR`, `Asia/Kolkata`, `DEMO` mode).
- Initial Seed State:
  - **₹10,000.00** fictional test-money wallet (`1,000,000` integer paise).
  - **2,200** deterministic synthetic transactions across 90 days.
  - **18** consistent settlement batches (`Net = Gross - Fees - Tax - Adjustments`).
  - **15** reconciliation exceptions across all 5 categories (`Amount mismatch`, `Missing provider record`, `Duplicate record`, `Settlement mismatch`, `Timing mismatch`).
  - **14** simulated refunds, **10** disputes, **3** routing rules, and **8** fictional merchants across all 6 segments (`D2C`, `E-commerce`, `Startups`, `NBFCs`, `Retail`, `Enterprise`).
- Wallet Controls:
  - Single top-up cap: **₹1,00,000.00**; cumulative wallet cap: **₹10,00,000.00**.
  - Idempotency keys guard top-ups (`DEMO_CREDIT`) and sandbox payments (`DEMO_DEBIT`) against double credits or double debits.
  - Wallet-funded refunds credit `DEMO_REFUND_CREDIT` back to the demo wallet.
  - All monetary values are stored in **integer paise** and formatted in `en-IN` INR notation (`₹`).

---

## 3. Captured Test / Sandbox Payment API Specifications

All 6 mock provider adapters (`PayU`, `Razorpay`, `PhonePe`, `Paytm`, `Cashfree`, `Pay10`) run **strictly locally** with illustrative benchmark values and never call external PSP endpoints. Official sandbox specifications are embedded in each adapter's `sandboxSpec` metadata for future backend-mediated integration:

| Provider | Official Docs | Sandbox Base Endpoint | Auth / Signature Mechanism | Server Env Vars |
| :--- | :--- | :--- | :--- | :--- |
| **PayU** | `https://docs.payu.in/` | `https://test.payu.in/_payment` & `/v3/transaction` | Server-side `SHA-512` hash (`key\|txnid\|...\|\|\|\|\|\|SALT`) | `PAYU_KEY`, `PAYU_SALT`, `PAYU_BASE_URL` |
| **Razorpay** | `https://razorpay.com/docs/payments/dashboard/account-settings/api-keys` | `https://api.razorpay.com/v1/orders` (`rzp_test_*`) | HTTP Basic Auth (`Key ID : Key Secret`) + HMAC-SHA256 | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` |
| **Cashfree** | `https://www.cashfree.com/docs/api-reference/authentication` | `https://sandbox.cashfree.com/pg/orders` | Headers: `x-client-id`, `x-client-secret`, `x-api-version` | `CASHFREE_CLIENT_ID`, `CASHFREE_CLIENT_SECRET`, `CASHFREE_API_VERSION` |
| **PhonePe / Paytm / Pay10** | Preprod / Stage sandbox specs | Local Mock Adapters | Server-side checksum / HMAC specs | Placeholders documented in adapter drawer |

---

## 4. Persistence, Auth & Security Limitations

- **Local Persistence:** Browser IndexedDB (`quickpay_merchant_os_db`) with `localStorage` fallback so Demo Mode works offline/without sign-in and survives page refreshes.
- **Cloud Persistence & Auth:** Firebase Auth (Google Sign-In) + Cloud Firestore (`firebase-blueprint.json`, hardened `firestore.rules` audited via `@firebase/eslint-plugin-security-rules`).
- **Critical Limitation Disclaimer:**
  - The Demo Test-Money Wallet is **NOT** a real bank account, PPI wallet, or redeemable stored-value product.
  - QUICKPAY is **NOT** production-ready and does not claim PCI-DSS, RBI PA/PG authorization, live bank settlement, or signed commercial PSP agreements.
