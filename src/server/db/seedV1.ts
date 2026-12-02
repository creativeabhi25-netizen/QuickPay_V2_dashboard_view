import 'dotenv/config';
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from './client.ts';
import { runMigrations } from './migrations.ts';

const DEFAULT_MERCHANT_ID = 'qp_merch_verve_d2c';

const CUSTOMER_NAMES = [
  'Aarav Sharma', 'Ananya Patel', 'Rohan Verma', 'Priya Nair', 'Kabir Mehta',
  'Sneha Iyer', 'Vikram Rao', 'Meera Joshi', 'Siddharth Kulkarni', 'Neha Kapoor',
  'Aditya Malhotra', 'Kavya Reddy', 'Arjun Deshmukh', 'Divya Bansal', 'Karan Singh',
  'Ishita Chatterjee', 'Nikhil Agarwal', 'Tanvi Menon', 'Rahul Saxena', 'Pooja Bhatt',
];

const PRODUCTS = [
  'Verve Espresso Blend (500g)',
  'Cold Brew Starter Kit',
  'Ceramic Pour-Over Dripper',
  'Monthly Coffee Subscription',
  'Artisan Matcha Tin (100g)',
  'Double-Wall Tasting Glasses',
  'Precision Brew Scale',
  'D2C Pantry Bundle',
];

const FAILURE_REASONS = [
  'U16: Risk threshold check declined by issuing bank',
  'Transaction timed out waiting for NPCI UPI collect confirmation',
  'Insufficient balance in customer funding account',
  'Card authentication (3DS) aborted by user',
  'Acquirer gateway temporary unavailability',
];

function deterministicRand(seed: number): () => number {
  let state = seed % 2147483647;
  if (state <= 0) state += 2147483646;
  return () => {
    state = (state * 16807) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

export function seedQuickPayV1(db: DatabaseSync): { merchantId: string; transactionCount: number } {
  const now = new Date('2026-12-01T18:00:00.000Z');
  const nowIso = now.toISOString();

  const existingCountRow = db
    .prepare('SELECT COUNT(*) as cnt FROM qp_transactions WHERE merchant_id = ?')
    .get(DEFAULT_MERCHANT_ID) as { cnt: number } | undefined;

  if (existingCountRow && existingCountRow.cnt >= 150) {
    return { merchantId: DEFAULT_MERCHANT_ID, transactionCount: existingCountRow.cnt };
  }

  db.exec('BEGIN;');
  try {
    db.prepare(`
      INSERT OR IGNORE INTO qp_merchants (
        id, name, business_name, support_email, website_url, gstin,
        settlement_cycle, test_balance_paise, default_provider, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      DEFAULT_MERCHANT_ID,
      'Verve D2C Store',
      'Verve Retail Commerce Pvt. Ltd.',
      'ops@verved2c.example',
      'https://verved2c.example',
      '27AABCV1234M1Z5',
      'T+1',
      25000000,
      'payu_sandbox',
      nowIso,
      nowIso
    );

    const insertProvider = db.prepare(`
      INSERT OR IGNORE INTO qp_provider_configs (
        id, merchant_id, provider_code, display_name, status, is_enabled,
        simulated_outage, priority, fee_bps, avg_latency_ms, success_rate, notes, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    insertProvider.run(
      'qpc_payu',
      DEFAULT_MERCHANT_ID,
      'payu_sandbox',
      'PayU Sandbox',
      'connected',
      1,
      0,
      1,
      175,
      245,
      97.4,
      'Connected to PayU test endpoints (test.payu.in) when PAYU_KEY/PAYU_SALT are configured.',
      nowIso
    );
    insertProvider.run(
      'qpc_mock',
      DEFAULT_MERCHANT_ID,
      'mock_provider',
      'Mock Provider',
      'simulated',
      1,
      0,
      2,
      165,
      135,
      98.8,
      'Deterministic local orchestration failover simulator for offline/sandbox testing.',
      nowIso
    );
    insertProvider.run(
      'qpc_razorpay',
      DEFAULT_MERCHANT_ID,
      'razorpay',
      'Razorpay',
      'coming_soon',
      0,
      0,
      3,
      195,
      0,
      0,
      'Planned adapter slot — disabled in this release.',
      nowIso
    );

    db.prepare(`
      INSERT OR IGNORE INTO qp_routing_rules (
        id, merchant_id, name, priority, method, min_amount_paise, max_amount_paise,
        primary_provider, fallback_provider, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'qpr_upi_primary',
      DEFAULT_MERCHANT_ID,
      'UPI Default -> PayU Sandbox with Mock Failover',
      1,
      'upi',
      100,
      10000000,
      'payu_sandbox',
      'mock_provider',
      1,
      nowIso
    );
    db.prepare(`
      INSERT OR IGNORE INTO qp_routing_rules (
        id, merchant_id, name, priority, method, min_amount_paise, max_amount_paise,
        primary_provider, fallback_provider, is_active, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'qpr_high_ticket_cards',
      DEFAULT_MERCHANT_ID,
      'High-Value Cards (> ₹5,000)',
      2,
      'card',
      500000,
      50000000,
      'payu_sandbox',
      'mock_provider',
      1,
      nowIso
    );

    const rand = deterministicRand(20261201);
    const totalTxns = 168;

    const insertTxn = db.prepare(`
      INSERT OR IGNORE INTO qp_transactions (
        id, merchant_id, txnid, mihpayid, amount_paise, currency, method, status, provider,
        product_info, customer_name, customer_email, customer_phone, failure_reason,
        raw_request_json, raw_response_json, timeline_json, verified_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertRefund = db.prepare(`
      INSERT OR IGNORE INTO qp_refunds (
        id, transaction_id, merchant_id, refund_token, mihpayid, amount_paise,
        status, reason, raw_response_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (let i = 0; i < totalTxns; i++) {
      const daysAgo = Math.floor((i / totalTxns) * 30);
      const hourOffset = Math.floor(rand() * 23);
      const minOffset = Math.floor(rand() * 59);
      const createdDate = new Date(
        now.getTime() - daysAgo * 86400000 - hourOffset * 3600000 - minOffset * 60000
      );
      const createdAt = createdDate.toISOString();

      // Method distribution: ~58% UPI, ~24% Card, ~11% Netbanking, ~7% Wallet
      const mRoll = rand();
      const method =
        mRoll < 0.58 ? 'upi' : mRoll < 0.82 ? 'card' : mRoll < 0.93 ? 'netbanking' : 'wallet';

      // Realistic INR amounts (₹249 to ₹48,500)
      const baseRupees =
        method === 'upi'
          ? 249 + Math.floor(rand() * 4800)
          : method === 'card'
            ? 1200 + Math.floor(rand() * 24000)
            : 899 + Math.floor(rand() * 14000);
      const amountPaise = baseRupees * 100;

      // Status distribution: ~79% success, ~11% failed, ~4% pending, ~2% created, ~2.5% refunded, ~1.5% partially_refunded
      const sRoll = rand();
      let status: string;
      if (sRoll < 0.79) status = 'success';
      else if (sRoll < 0.90) status = 'failed';
      else if (sRoll < 0.94) status = 'pending';
      else if (sRoll < 0.96) status = 'created';
      else if (sRoll < 0.985) status = 'refunded';
      else status = 'partially_refunded';

      const provider = rand() < 0.72 ? 'payu_sandbox' : 'mock_provider';
      const customerName = CUSTOMER_NAMES[i % CUSTOMER_NAMES.length];
      const emailSlug = customerName.toLowerCase().replace(/[^a-z]/g, '.');
      const customerEmail = `${emailSlug}${10 + (i % 89)}@customer.example`;
      const customerPhone = `98${String(10000000 + ((i * 7919) % 89999999))}`;
      const productInfo = PRODUCTS[i % PRODUCTS.length];

      const seq = String(1001 + i);
      const txnid = `QP2026${createdDate.toISOString().slice(5, 10).replace('-', '')}${seq}`;
      const mihpayid = status === 'created' ? null : `4039937155${String(200000 + i * 17)}`;
      const failureReason =
        status === 'failed' ? FAILURE_REASONS[i % FAILURE_REASONS.length] : null;

      const amountFormatted = (amountPaise / 100).toFixed(2);
      const rawRequest = {
        txnid,
        amount: amountFormatted,
        currency: 'INR',
        productinfo: productInfo,
        firstname: customerName.split(' ')[0],
        email: customerEmail,
        phone: customerPhone,
        preferred_method: method,
        provider_route: provider,
        sandbox: true,
      };

      const payuMode =
        method === 'upi' ? 'UPI' : method === 'card' ? 'CC' : method === 'netbanking' ? 'NB' : 'CASH';

      const rawResponse =
        status === 'created'
          ? { note: 'Intent initialized; awaiting checkout submission.' }
          : {
              mihpayid,
              mode: payuMode,
              status:
                status === 'success' || status === 'refunded' || status === 'partially_refunded'
                  ? 'success'
                  : status,
              txnid,
              amount: amountFormatted,
              productinfo: productInfo,
              bank_ref_num: `UTR${createdDate.getUTCFullYear()}${String(440000 + i * 29)}`,
              error: status === 'failed' ? 'E500' : 'E000',
              error_Message: failureReason ?? 'No Error',
              PG_TYPE: method === 'upi' ? 'UPI-PG' : 'AXIS-PG',
              simulated: true,
            };

      const timeline: Array<{ label: string; timestamp: string; detail: string; tone: string }> = [
        {
          label: 'Order & intent created',
          timestamp: createdAt,
          detail: `txnid ${txnid} initialized for ₹${amountFormatted}`,
          tone: 'info',
        },
        {
          label: `Routed to ${provider === 'payu_sandbox' ? 'PayU Sandbox' : 'Mock Provider'}`,
          timestamp: new Date(createdDate.getTime() + 180).toISOString(),
          detail: `Priority 1 ${method.toUpperCase()} routing rule matched`,
          tone: 'info',
        },
      ];

      if (status !== 'created') {
        timeline.push({
          label:
            status === 'failed'
              ? 'Payment failed at provider'
              : status === 'pending'
                ? 'Awaiting final confirmation'
                : 'Authorized & captured',
          timestamp: new Date(createdDate.getTime() + 2400).toISOString(),
          detail:
            status === 'failed'
              ? failureReason ?? 'Declined by issuer'
              : `mihpayid ${mihpayid} · ${payuMode}`,
          tone: status === 'failed' ? 'danger' : status === 'pending' ? 'warning' : 'success',
        });
      }

      if (status === 'refunded' || status === 'partially_refunded') {
        timeline.push({
          label: status === 'refunded' ? 'Full refund processed' : 'Partial refund processed',
          timestamp: new Date(createdDate.getTime() + 7200000).toISOString(),
          detail: status === 'refunded' ? `Refunded ₹${amountFormatted}` : 'Partial refund settled',
          tone: 'info',
        });
      }

      const txnId = `qp_txn_${seq}`;
      const verifiedAt =
        status === 'success' || status === 'refunded' || status === 'partially_refunded'
          ? new Date(createdDate.getTime() + 2600).toISOString()
          : null;

      insertTxn.run(
        txnId,
        DEFAULT_MERCHANT_ID,
        txnid,
        mihpayid,
        amountPaise,
        'INR',
        method,
        status,
        provider,
        productInfo,
        customerName,
        customerEmail,
        customerPhone,
        failureReason,
        JSON.stringify(rawRequest),
        JSON.stringify(rawResponse),
        JSON.stringify(timeline),
        verifiedAt,
        createdAt,
        createdAt
      );

      if (status === 'refunded' || status === 'partially_refunded') {
        const refundAmount =
          status === 'refunded' ? amountPaise : Math.max(100, Math.round(amountPaise * 0.4));
        const refundDate = new Date(createdDate.getTime() + 7200000).toISOString();
        insertRefund.run(
          `qp_ref_${seq}`,
          txnId,
          DEFAULT_MERCHANT_ID,
          `QPREF${seq}`,
          mihpayid,
          refundAmount,
          'processed',
          status === 'refunded' ? 'Customer requested order cancellation' : 'Partial SKU return',
          JSON.stringify({
            status: 1,
            msg: 'Refund Request Queued/Processed (Seeded)',
            request_id: `REQ${seq}`,
            refund_paise: refundAmount,
          }),
          refundDate,
          refundDate
        );
      }
    }

    // Seed 8 simulated settlements (last 8 settlement batches including pending & processed)
    const insertSettlement = db.prepare(`
      INSERT OR IGNORE INTO qp_settlements (
        id, merchant_id, settlement_ref, cycle_type, gross_paise, fee_paise,
        expected_paise, settled_paise, status, payout_date, is_simulated, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const settlementCycles = [
      { id: 'qp_stl_1', ref: 'STL-20261201-01', daysAgo: 0, cycle: 'T+1', gross: 18450000, status: 'pending' },
      { id: 'qp_stl_2', ref: 'STL-20261130-01', daysAgo: 1, cycle: 'T+1', gross: 24120000, status: 'processing' },
      { id: 'qp_stl_3', ref: 'STL-20261129-01', daysAgo: 2, cycle: 'T+0', gross: 19880000, status: 'processed' },
      { id: 'qp_stl_4', ref: 'STL-20261127-01', daysAgo: 4, cycle: 'T+1', gross: 31250000, status: 'processed' },
      { id: 'qp_stl_5', ref: 'STL-20261124-01', daysAgo: 7, cycle: 'T+1', gross: 27600000, status: 'processed' },
      { id: 'qp_stl_6', ref: 'STL-20261120-01', daysAgo: 11, cycle: 'T+1', gross: 22940000, status: 'processed' },
      { id: 'qp_stl_7', ref: 'STL-20261115-01', daysAgo: 16, cycle: 'T+0', gross: 19410000, status: 'processed' },
      { id: 'qp_stl_8', ref: 'STL-20261110-01', daysAgo: 21, cycle: 'T+1', gross: 26390000, status: 'processed' },
    ];

    for (const s of settlementCycles) {
      const fee = Math.round(s.gross * 0.0175);
      const expected = s.gross - fee;
      const settled = s.status === 'processed' ? expected : 0;
      const dt = new Date(now.getTime() - s.daysAgo * 86400000).toISOString().slice(0, 10);
      insertSettlement.run(
        s.id,
        DEFAULT_MERCHANT_ID,
        s.ref,
        s.cycle,
        s.gross,
        fee,
        expected,
        settled,
        s.status,
        dt,
        1,
        nowIso
      );
    }

    // Seed Contacts, Fund Accounts & Sample Payouts (for Phase 3 readiness)
    db.prepare(`
      INSERT OR IGNORE INTO qp_contacts (id, merchant_id, name, email, phone, type, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      'qp_cnt_1',
      DEFAULT_MERCHANT_ID,
      'BlueDart Logistics Vendor',
      'billing@logistics.example',
      '9820112233',
      'vendor',
      nowIso
    );
    db.prepare(`
      INSERT OR IGNORE INTO qp_fund_accounts (id, merchant_id, contact_id, account_type, masked_account, ifsc, vpa, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'qp_fa_1',
      DEFAULT_MERCHANT_ID,
      'qp_cnt_1',
      'bank_account',
      'XXXX-XXXX-4418',
      'HDFC0000240',
      null,
      nowIso
    );
    db.prepare(`
      INSERT OR IGNORE INTO qp_payouts (id, merchant_id, fund_account_id, amount_paise, mode, purpose, status, utr, failure_reason, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'qp_po_1',
      DEFAULT_MERCHANT_ID,
      'qp_fa_1',
      4500000,
      'IMPS',
      'vendor_payout',
      'processed',
      'UTR63358910234',
      null,
      nowIso,
      nowIso
    );

    db.exec('COMMIT;');
    return { merchantId: DEFAULT_MERCHANT_ID, transactionCount: totalTxns };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

// Allow standalone CLI execution: npm run db:seed
if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('seedV1.ts')
) {
  const db = getDb();
  runMigrations(db);
  const res = seedQuickPayV1(db);
  console.log(`QuickPay v1 seeded: ${res.transactionCount} transactions for ${res.merchantId}`);
}
