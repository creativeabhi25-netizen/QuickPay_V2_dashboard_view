import crypto from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/server/app.ts';
import { openDatabase, setDbForTesting } from '../src/server/db/client.ts';
import { runMigrations } from '../src/server/db/migrations.ts';
import { seedDatabase } from '../src/server/db/seed.ts';
import { seedQuickPayV1 } from '../src/server/db/seedV1.ts';
import {
  assertMatchingAmountAndTxnId,
  buildPayuRequestHashString,
  buildPayuResponseHashString,
  computePayuCommandHash,
  computePayuRequestHash,
  computePayuResponseHash,
  verifyPayuResponseHash,
} from '../src/server/utils/payuHash.ts';

describe('QuickPay Phase 1 — PayU Hash Functions, Seed Data & V1 APIs', () => {
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    const db = openDatabase(':memory:');
    setDbForTesting(db);
    runMigrations(db);
    seedDatabase(db);
    seedQuickPayV1(db);
    app = createApp();
  });

  describe('PayU SHA-512 Hash & Integrity Verification', () => {
    it('computes PayU request hash with 5 UDF slots and 6 trailing pipes', () => {
      const input = {
        key: 'gtKFFx',
        txnid: 'QP1700000001',
        amount: '10.00',
        productinfo: 'Coffee Starter Kit',
        firstname: 'Aarav',
        email: 'aarav@example.com',
        udf1: 'ord_1',
        udf2: '',
        udf3: '',
        udf4: '',
        udf5: 'v1',
        salt: 'eCwWELxi',
      };

      const raw = buildPayuRequestHashString(input);
      expect(raw).toBe(
        'gtKFFx|QP1700000001|10.00|Coffee Starter Kit|Aarav|aarav@example.com|ord_1||||v1||||||eCwWELxi'
      );

      const expected = crypto.createHash('sha512').update(raw, 'utf8').digest('hex').toLowerCase();
      expect(computePayuRequestHash(input)).toBe(expected);
      expect(expected).toHaveLength(128);
    });

    it('verifies PayU reverse response hash in constant time and rejects tampering', () => {
      const responseFields = {
        salt: 'eCwWELxi',
        status: 'success',
        udf5: 'v1',
        udf4: '',
        udf3: '',
        udf2: '',
        udf1: 'ord_1',
        email: 'aarav@example.com',
        firstname: 'Aarav',
        productinfo: 'Coffee Starter Kit',
        amount: '10.00',
        txnid: 'QP1700000001',
        key: 'gtKFFx',
      };

      const rawReverse = buildPayuResponseHashString(responseFields);
      expect(rawReverse).toBe(
        'eCwWELxi|success||||||v1||||ord_1|aarav@example.com|Aarav|Coffee Starter Kit|10.00|QP1700000001|gtKFFx'
      );

      const validHash = computePayuResponseHash(responseFields);
      expect(verifyPayuResponseHash(responseFields, validHash)).toBe(true);
      expect(verifyPayuResponseHash({ ...responseFields, amount: '1.00' }, validHash)).toBe(false);
      expect(verifyPayuResponseHash(responseFields, '0'.repeat(128))).toBe(false);
    });

    it('computes postservice command hashes and validates matching txnid and amount', () => {
      const cmdHash = computePayuCommandHash('gtKFFx', 'verify_payment', 'QP1700000001', 'eCwWELxi');
      expect(cmdHash).toBe(
        crypto
          .createHash('sha512')
          .update('gtKFFx|verify_payment|QP1700000001|eCwWELxi', 'utf8')
          .digest('hex')
      );

      expect(assertMatchingAmountAndTxnId('QP1700000001', 1000, 'QP1700000001', '10.00')).toEqual({
        valid: true,
      });
      expect(assertMatchingAmountAndTxnId('QP1700000001', 1000, 'QP1700000001', '10.50')).toEqual({
        valid: false,
        reason: 'amount_mismatch',
      });
      expect(assertMatchingAmountAndTxnId('QP1700000001', 1000, 'QP9999999', '10.00')).toEqual({
        valid: false,
        reason: 'txnid_mismatch',
      });
    });
  });

  describe('Phase 1 Overview, Balance & Payments Endpoints', () => {
    it('returns merchant balance/mode without leaking secrets and tops up test balance', async () => {
      const res = await request(app).get('/api/v1/merchant');
      expect(res.status).toBe(200);
      expect(res.body.merchant.mode).toBe('test');
      expect(res.body.merchant.liveModeDisabledReason).toBe('Disabled in this build');
      expect(res.body.merchant.testBalancePaise).toBe(25000000);
      expect(JSON.stringify(res.body)).not.toContain('PAYU_SALT');

      const topupRes = await request(app)
        .post('/api/v1/balance/topup')
        .send({ amountInr: 15000 });
      expect(topupRes.status).toBe(200);
      expect(topupRes.body.testBalancePaise).toBe(26500000);
    });

    it('returns overview KPIs, 7d/30d series, method mix, providers, and recent txns', async () => {
      const res30 = await request(app).get('/api/v1/overview?range=30d');
      expect(res30.status).toBe(200);
      expect(res30.body.kpis.transactionCount).toBeGreaterThanOrEqual(150);
      expect(res30.body.volumeSeries).toHaveLength(30);
      expect(res30.body.methodMix.length).toBe(4);
      expect(res30.body.providers.map((p: { code: string }) => p.code)).toEqual([
        'payu_sandbox',
        'mock_provider',
        'razorpay',
      ]);
      expect(res30.body.recentTransactions).toHaveLength(8);

      const res7 = await request(app).get('/api/v1/overview?range=7d');
      expect(res7.status).toBe(200);
      expect(res7.body.volumeSeries).toHaveLength(7);
    });

    it('filters payments ledger and returns transaction detail drawer payload', async () => {
      const listRes = await request(app).get('/api/v1/payments?method=upi&status=success&pageSize=10');
      expect(listRes.status).toBe(200);
      expect(listRes.body.total).toBeGreaterThan(40);
      expect(listRes.body.payments).toHaveLength(10);

      const firstTxnId = listRes.body.payments[0].txnid;
      const searchRes = await request(app).get(`/api/v1/payments?q=${firstTxnId}`);
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.payments[0].txnid).toBe(firstTxnId);

      const detailRes = await request(app).get(`/api/v1/payments/${firstTxnId}`);
      expect(detailRes.status).toBe(200);
      expect(detailRes.body.payment.txnid).toBe(firstTxnId);
      expect(Array.isArray(detailRes.body.payment.timeline)).toBe(true);
      expect(detailRes.body.payment.rawRequest).toBeTruthy();
      expect(detailRes.body.payment.rawResponse).toBeTruthy();
    });
  });
});
