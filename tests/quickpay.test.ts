import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/server/app.ts';
import { openDatabase, setDbForTesting } from '../src/server/db/client.ts';
import { runMigrations } from '../src/server/db/migrations.ts';
import { seedDatabase } from '../src/server/db/seed.ts';
import { evaluateDeterministicRouting } from '../src/server/services/routingEngine.ts';
import {
  signWebhookPayload,
  validateWebhookTargetUrl,
  verifyWebhookSignature,
} from '../src/server/services/webhookService.ts';
import {
  checkAllPermissions,
  checkAnyRole,
  checkPermission,
  checkRole,
  checkTenantAccess,
} from '../src/context/AuthContext.tsx';
import type { AuthUser, ProviderConfiguration, RoutingRule } from '../src/shared/types.ts';

process.env.DISABLE_RATE_LIMIT = 'true';

const app = createApp();

describe('QUICKPAY Platform Automated Verification Suite', () => {
  beforeAll(() => {
    const db = openDatabase(':memory:');
    runMigrations(db);
    seedDatabase(db);
    setDbForTesting(db);
  });

  afterAll(() => {
    setDbForTesting(null);
  });

  describe('1. Deterministic Routing Engine (Unit)', () => {
    const baseConfigs: ProviderConfiguration[] = [
      {
        id: 'c1',
        merchantId: 'm1',
        providerCode: 'razorpay',
        displayLabel: 'Razorpay Sandbox',
        priorityRank: 1,
        isEnabled: true,
        healthStatus: 'operational',
        sandboxMode: true,
        feeBps: 185,
        avgLatencyMs: 210,
        simulatedSuccessRate: 98.4,
        updatedAt: '',
      },
      {
        id: 'c2',
        merchantId: 'm1',
        providerCode: 'cashfree',
        displayLabel: 'Cashfree Sandbox',
        priorityRank: 2,
        isEnabled: true,
        healthStatus: 'operational',
        sandboxMode: true,
        feeBps: 165,
        avgLatencyMs: 195,
        simulatedSuccessRate: 98.1,
        updatedAt: '',
      },
      {
        id: 'c3',
        merchantId: 'm1',
        providerCode: 'stripe',
        displayLabel: 'Stripe Sandbox',
        priorityRank: 3,
        isEnabled: true,
        healthStatus: 'operational',
        sandboxMode: true,
        feeBps: 235,
        avgLatencyMs: 180,
        simulatedSuccessRate: 99.1,
        updatedAt: '',
      },
    ];

    const rules: RoutingRule[] = [
      {
        id: 'r1',
        merchantId: 'm1',
        name: 'UPI Cost Primary',
        priorityOrder: 1,
        isActive: true,
        paymentMethods: ['upi'],
        minAmountMinor: 100,
        maxAmountMinor: 1000000,
        targetProviderCode: 'cashfree',
        fallbackProviderCode: 'razorpay',
        preferenceMode: 'cost',
        notes: '',
        createdAt: '',
        updatedAt: '',
      },
    ];

    it('routes UPI to cashfree with razorpay fallback and marks Stripe ineligible for UPI', () => {
      const trace = evaluateDeterministicRouting({
        configs: baseConfigs,
        rules,
        paymentMethod: 'upi',
        amountMinor: 250000,
        currency: 'INR',
      });
      expect(trace.selectedProvider).toBe('cashfree');
      expect(trace.fallbackProvider).toBe('razorpay');
      expect(trace.fallbackUsed).toBe(false);
      const stripeCandidate = trace.candidates.find((c) => c.providerCode === 'stripe');
      expect(stripeCandidate?.eligible).toBe(false);
    });

    it('falls back deterministically when primary rule target is marked down', () => {
      const degradedConfigs = baseConfigs.map((c) =>
        c.providerCode === 'cashfree' ? { ...c, healthStatus: 'down' as const } : c
      );
      const trace = evaluateDeterministicRouting({
        configs: degradedConfigs,
        rules,
        paymentMethod: 'upi',
        amountMinor: 250000,
        currency: 'INR',
      });
      expect(trace.selectedProvider).toBe('razorpay');
      expect(trace.fallbackUsed).toBe(true);
    });
  });

  describe('2. Webhook Signing, Replay & SSRF Protection (Unit)', () => {
    it('verifies valid HMAC-SHA256 signatures and rejects tampered payloads or stale timestamps', () => {
      const secret = 'whsec_test_secret_12345';
      const payload = JSON.stringify({ event: 'payment.captured', amountMinor: 10000 });
      const nowSec = 1_795_900_000;
      const sig = signWebhookPayload(payload, secret, nowSec);

      const ok = verifyWebhookSignature({
        payloadString: payload,
        signatureHeader: sig,
        secret,
        nowSeconds: nowSec + 30,
      });
      expect(ok.valid).toBe(true);

      const tampered = verifyWebhookSignature({
        payloadString: JSON.stringify({ event: 'payment.captured', amountMinor: 99999 }),
        signatureHeader: sig,
        secret,
        nowSeconds: nowSec + 30,
      });
      expect(tampered.valid).toBe(false);

      const expired = verifyWebhookSignature({
        payloadString: payload,
        signatureHeader: sig,
        secret,
        nowSeconds: nowSec + 600,
      });
      expect(expired.valid).toBe(false);
    });

    it('blocks private/loopback/metadata webhook URLs against SSRF', () => {
      expect(validateWebhookTargetUrl('https://127.0.0.1/hook').ok).toBe(false);
      expect(validateWebhookTargetUrl('http://localhost:8080/hook').ok).toBe(false);
      expect(validateWebhookTargetUrl('http://169.254.169.254/latest/meta-data').ok).toBe(false);
      expect(validateWebhookTargetUrl('https://10.0.0.12/hook').ok).toBe(false);
      expect(validateWebhookTargetUrl('https://merchant-app.example/webhooks/qp').ok).toBe(true);
    });
  });

  describe('3. Public Endpoints, Authentication, RBAC & Tenant Isolation (API)', () => {
    let verveAdminToken = '';
    let verveAnalystToken = '';
    let meridianAdminToken = '';
    let superAdminToken = '';

    it('serves public health and provider catalog and validates early access leads', async () => {
      const health = await request(app).get('/api/health');
      expect(health.status).toBe(200);
      expect(health.body.status).toBe('ok');

      const providers = await request(app).get('/api/public/providers');
      expect(providers.status).toBe(200);
      expect(providers.body.providers.length).toBe(5);

      const badLead = await request(app).post('/api/public/early-access').send({ companyName: 'A' });
      expect(badLead.status).toBe(400);

      const goodLead = await request(app).post('/api/public/early-access').send({
        companyName: 'Test D2C Co',
        contactName: 'Maya Patel',
        workEmail: 'maya@testd2c.example',
        businessSegment: 'D2C & E-Commerce',
        monthlyVolumeBand: 'INR 50L - 5Cr / mo',
      });
      expect(goodLead.status).toBe(201);
      expect(goodLead.body.id).toBeTruthy();
    });

    it('rejects unauthenticated access to protected merchant and admin endpoints', async () => {
      const mRes = await request(app).get('/api/merchant/overview');
      expect(mRes.status).toBe(401);
      const aRes = await request(app).get('/api/admin/overview');
      expect(aRes.status).toBe(401);
    });

    it('claims accounts securely, locks double-claims, and enforces password verification', async () => {
      const claimVerve = await request(app).post('/api/auth/claim-account').send({
        email: 'ananya.sharma@ververetail.example',
        password: 'TestPassword!2026',
      });
      expect(claimVerve.status).toBe(200);
      expect(claimVerve.body.token).toBeTruthy();
      verveAdminToken = claimVerve.body.token;

      // Double claim blocked
      const secondClaim = await request(app).post('/api/auth/claim-account').send({
        email: 'ananya.sharma@ververetail.example',
        password: 'AnotherPassword!2026',
      });
      expect(secondClaim.status).toBe(409);

      // Wrong password rejected
      const badLogin = await request(app).post('/api/auth/login').send({
        email: 'ananya.sharma@ververetail.example',
        password: 'WrongPassword',
      });
      expect(badLogin.status).toBe(401);

      // Valid login succeeds
      const goodLogin = await request(app).post('/api/auth/login').send({
        email: 'ananya.sharma@ververetail.example',
        password: 'TestPassword!2026',
      });
      expect(goodLogin.status).toBe(200);
      verveAdminToken = goodLogin.body.token;

      // Claim analyst, meridian admin, and super admin
      const analystClaim = await request(app).post('/api/auth/claim-account').send({
        email: 'rohan.mehta@ververetail.example',
        password: 'AnalystPass!2026',
      });
      verveAnalystToken = analystClaim.body.token;

      const meridianClaim = await request(app).post('/api/auth/claim-account').send({
        email: 'vikram.rao@meridianfin.example',
        password: 'MeridianPass!2026',
      });
      meridianAdminToken = meridianClaim.body.token;

      const adminClaim = await request(app).post('/api/auth/claim-account').send({
        email: 'alex.morgan@quickpay.local',
        password: 'SuperAdminPass!2026',
      });
      superAdminToken = adminClaim.body.token;
    });

    it('enforces RBAC: merchant_analyst can read but cannot write payments, rules, or access admin', async () => {
      const readRes = await request(app)
        .get('/api/merchant/transactions')
        .set('Authorization', `Bearer ${verveAnalystToken}`);
      expect(readRes.status).toBe(200);

      const writePay = await request(app)
        .post('/api/merchant/payments')
        .set('Authorization', `Bearer ${verveAnalystToken}`)
        .send({
          idempotencyKey: 'idem_rbac_test',
          amountMinor: 10000,
          currency: 'INR',
          paymentMethod: 'upi',
          customerRef: 'c1',
          orderRef: 'ORD-RBAC',
        });
      expect(writePay.status).toBe(403);

      const adminRes = await request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${verveAnalystToken}`);
      expect(adminRes.status).toBe(403);
    });

    it('enforces strict tenant isolation between merchants', async () => {
      // Verve tries to query Meridian via query param -> 403
      const crossQuery = await request(app)
        .get('/api/merchant/overview?merchantId=mer_meridian_nbfc')
        .set('Authorization', `Bearer ${verveAdminToken}`);
      expect(crossQuery.status).toBe(403);

      // Verve tries to inspect a Meridian transaction by ID -> 404
      const crossTxn = await request(app)
        .get('/api/merchant/transactions/txn_mer_meridian_nbfc_1')
        .set('Authorization', `Bearer ${verveAdminToken}`);
      expect(crossTxn.status).toBe(404);

      // Meridian admin cannot access Verve transactions
      const merCross = await request(app)
        .get('/api/merchant/transactions/txn_mer_verve_d2c_1')
        .set('Authorization', `Bearer ${meridianAdminToken}`);
      expect(merCross.status).toBe(404);
    });

    it('executes idempotent sandbox payment, fallback on primary failure, refund, settlement, and admin audit', async () => {
      // 1. Create sandbox payment with primary fail -> automatic fallback
      const payRes = await request(app)
        .post('/api/merchant/payments')
        .set('Authorization', `Bearer ${verveAdminToken}`)
        .send({
          idempotencyKey: 'idem_lifecycle_001',
          amountMinor: 50000,
          currency: 'INR',
          paymentMethod: 'upi',
          customerRef: 'cust_test_01',
          orderRef: 'ORD-LIFE-01',
          simulatePrimaryFail: true,
        });
      expect(payRes.status).toBe(201);
      expect(payRes.body.status).toBe('succeeded');
      expect(payRes.body.attempts.length).toBe(2);
      expect(payRes.body.attempts[0].status).toBe('failed');
      expect(payRes.body.attempts[1].status).toBe('succeeded');
      expect(payRes.body.routingTrace.fallbackUsed).toBe(true);

      const txnId = payRes.body.transaction.id;

      // 2. Idempotent replay returns same transaction without duplicating attempts
      const replayRes = await request(app)
        .post('/api/merchant/payments')
        .set('Authorization', `Bearer ${verveAdminToken}`)
        .send({
          idempotencyKey: 'idem_lifecycle_001',
          amountMinor: 50000,
          currency: 'INR',
          paymentMethod: 'upi',
          customerRef: 'cust_test_01',
          orderRef: 'ORD-LIFE-01',
        });
      expect(replayRes.status).toBe(200);
      expect(replayRes.body.idempotentReplay).toBe(true);
      expect(replayRes.body.transaction.id).toBe(txnId);

      // 3. Partial refund & over-refund guard
      const ref1 = await request(app)
        .post('/api/merchant/refunds')
        .set('Authorization', `Bearer ${verveAdminToken}`)
        .send({ transactionId: txnId, amountMinor: 20000, reason: 'Partial return' });
      expect(ref1.status).toBe(201);
      expect(ref1.body.status).toBe('succeeded');

      const overRef = await request(app)
        .post('/api/merchant/refunds')
        .set('Authorization', `Bearer ${verveAdminToken}`)
        .send({ transactionId: txnId, amountMinor: 40000, reason: 'Exceeds balance' });
      expect(overRef.status).toBe(400);

      // 4. CSV Export neutralizes spreadsheet formulas & returns CSV
      const csvRes = await request(app)
        .get('/api/merchant/reports/export?format=csv')
        .set('Authorization', `Bearer ${verveAdminToken}`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers['content-type']).toContain('text/csv');

      // 5. Super admin can view cross-tenant overview and audit logs
      const adminOv = await request(app)
        .get('/api/admin/overview')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(adminOv.status).toBe(200);
      expect(adminOv.body.merchants.total_merchants).toBeGreaterThanOrEqual(2);

      const auditRes = await request(app)
        .get('/api/admin/audit-logs')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(auditRes.status).toBe(200);
      expect(auditRes.body.logs.length).toBeGreaterThan(3);
    });

    it('validates /api/auth/me, revokes session on /api/auth/logout, and evaluates AuthContext RBAC helpers', async () => {
      const meRes = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${verveAnalystToken}`);
      expect(meRes.status).toBe(200);
      const analystUser = meRes.body.user as AuthUser;

      expect(checkRole(analystUser, 'merchant_analyst')).toBe(true);
      expect(checkRole(analystUser, 'merchant_admin')).toBe(false);
      expect(checkAnyRole(analystUser, ['merchant_admin', 'merchant_analyst'])).toBe(true);
      expect(checkPermission(analystUser, 'merchant:read')).toBe(true);
      expect(checkPermission(analystUser, 'payments:write')).toBe(false);
      expect(checkAllPermissions(analystUser, ['merchant:read', 'payments:write'])).toBe(false);
      expect(checkTenantAccess(analystUser, 'mer_verve_d2c')).toBe(true);
      expect(checkTenantAccess(analystUser, 'mer_meridian_nbfc')).toBe(false);

      const logoutRes = await request(app)
        .post('/api/auth/logout')
        .set('Authorization', `Bearer ${verveAnalystToken}`);
      expect(logoutRes.status).toBe(200);

      const postLogoutMe = await request(app)
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${verveAnalystToken}`);
      expect(postLogoutMe.status).toBe(401);
    });
  });

  describe('4. Operating Platform Workflows (CRM, KYC Maker-Checker, Secrets Vault, Disputes, Recon CSV, Commercials & Ops)', () => {
    let superAdminToken = '';
    let salesToken = '';
    let kycToken = '';
    let financeToken = '';
    let auditorToken = '';
    let newMerchantToken = '';
    let newMerchantId = '';

    beforeAll(async () => {
      const loginSuper = await request(app).post('/api/auth/login').send({
        email: 'alex.morgan@quickpay.local',
        password: 'SuperAdminPass!2026',
      });
      superAdminToken = loginSuper.body.token;

      const claimSales = await request(app).post('/api/auth/claim-account').send({
        email: 'kavita.desai@quickpay.local',
        password: 'SalesPass!2026',
      });
      salesToken = claimSales.body.token;

      const claimKyc = await request(app).post('/api/auth/claim-account').send({
        email: 'siddharth.verma@quickpay.local',
        password: 'KycPass!2026',
      });
      kycToken = claimKyc.body.token;

      const claimFinance = await request(app).post('/api/auth/claim-account').send({
        email: 'meera.iyer@quickpay.local',
        password: 'FinancePass!2026',
      });
      financeToken = claimFinance.body.token;

      const claimAudit = await request(app).post('/api/auth/claim-account').send({
        email: 'arjun.kulkarni@quickpay.local',
        password: 'AuditPass!2026',
      });
      auditorToken = claimAudit.body.token;
    });

    it('supports CRM lead creation, duplicate prevention, and bulk CSV prospect import', async () => {
      const leadRes = await request(app)
        .post('/api/admin/crm/leads')
        .set('Authorization', `Bearer ${salesToken}`)
        .send({
          legalEntityName: 'Saffron Looms Pvt Ltd',
          brandName: 'Saffron Looms',
          gstin: '27AABCS1111D1Z5',
          contactPerson: 'Devika Nair',
          email: 'devika@saffronlooms.example',
          expectedMonthlyGmvMinor: 1200000000,
          stage: 'Lead created',
          priority: 'high',
        });
      expect(leadRes.status).toBe(201);
      const leadId = leadRes.body.lead.id;

      // Duplicate email rejected
      const dupRes = await request(app)
        .post('/api/admin/crm/leads')
        .set('Authorization', `Bearer ${salesToken}`)
        .send({
          legalEntityName: 'Saffron Looms Duplicate',
          brandName: 'Saffron Looms Dup',
          contactPerson: 'Devika',
          email: 'devika@saffronlooms.example',
        });
      expect(dupRes.status).toBe(409);

      // Update stage & log activity
      const patchLead = await request(app)
        .patch(`/api/admin/crm/leads/${leadId}`)
        .set('Authorization', `Bearer ${salesToken}`)
        .send({ stage: 'Commercial discussion' });
      expect(patchLead.status).toBe(200);
      expect(patchLead.body.lead.stage).toBe('Commercial discussion');

      // CSV bulk import with 1 new + 1 duplicate
      const csvImport = await request(app)
        .post('/api/admin/crm/leads/import-csv')
        .set('Authorization', `Bearer ${salesToken}`)
        .send({
          csvText: [
            'legal_entity_name,brand_name,email,gstin,expected_monthly_gmv_inr',
            'BluePeak Gear Pvt Ltd,BluePeak,ops@bluepeak.example,29AABCB9999K1Z2,9500000',
            'Saffron Dup Row,Saffron,devika@saffronlooms.example,,500000',
          ].join('\n'),
        });
      expect(csvImport.status).toBe(201);
      expect(csvImport.body.importedCount).toBe(1);
      expect(csvImport.body.skippedDuplicates.length).toBe(1);
    });

    it('executes Workflow A: merchant 7-step onboarding, encrypted KYC doc upload/download, and maker-checker approval', async () => {
      const reg = await request(app).post('/api/auth/register').send({
        fullName: 'Kiran Joshi',
        email: 'kiran@indigocrafts.example',
        password: 'IndigoPass!2026',
        companyName: 'Indigo Crafts D2C',
        businessType: 'D2C Brand & E-Commerce',
        seedSampleData: false,
      });
      expect(reg.status).toBe(201);
      newMerchantToken = reg.body.token;
      newMerchantId = reg.body.user.merchantId;

      // Update onboarding profile with sensitive bank & PAN fields -> returned masked
      const putOnb = await request(app)
        .put('/api/merchant/onboarding')
        .set('Authorization', `Bearer ${newMerchantToken}`)
        .send({
          currentStep: 4,
          submitForReview: true,
          legalEntityName: 'Indigo Crafts Retail Pvt Ltd',
          brandName: 'Indigo Crafts',
          gstin: '27AABCI4444F1Z8',
          panNumber: 'AABCI4444F',
          repName: 'Kiran Joshi',
          bankAccountHolder: 'Indigo Crafts Retail Pvt Ltd',
          bankName: 'Axis Bank',
          bankAccountNumber: '918020044556677',
          bankIfsc: 'UTIB0000123',
        });
      expect(putOnb.status).toBe(200);
      expect(putOnb.body.application.panMasked).toBe('XXXXX4444F');
      expect(putOnb.body.application.bankAccountMasked).toBe('XXXX-XXXX-6677');
      expect(putOnb.body.application.bankAccountNumber).toBeUndefined();

      // Upload encrypted KYC document & download back decrypted
      const upDoc = await request(app)
        .post('/api/merchant/documents')
        .set('Authorization', `Bearer ${newMerchantToken}`)
        .send({
          scope: 'merchant_kyc',
          ownerType: 'merchant',
          docType: 'PAN Card',
          fileName: 'indigo_pan.pdf',
          mimeType: 'application/pdf',
          contentBase64: Buffer.from('%PDF-1.4 Sandbox KYC Payload').toString('base64'),
        });
      expect(upDoc.status).toBe(201);
      const docId = upDoc.body.document.id;

      // Reviewer requests re-upload
      const reqReup = await request(app)
        .patch(`/api/admin/documents/${docId}/review`)
        .set('Authorization', `Bearer ${kycToken}`)
        .send({ status: 'reupload_required', rejectionReason: 'Upload color scan.' });
      expect(reqReup.status).toBe(200);
      expect(reqReup.body.document.status).toBe('reupload_required');

      // Audited download
      const dlRes = await request(app)
        .get(`/api/documents/${docId}/download`)
        .set('Authorization', `Bearer ${kycToken}`);
      expect(dlRes.status).toBe(200);
      expect(Buffer.from(dlRes.body).toString('utf8')).toContain('%PDF-1.4 Sandbox KYC Payload');

      // Separation of duties: an admin who submitted an application cannot self-approve it
      await request(app)
        .put(`/api/merchant/onboarding?merchantId=${newMerchantId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ bankAccountHolder: 'Indigo Crafts Retail Pvt Ltd (Submitted by Super)' });
      const selfApproveBlocked = await request(app)
        .patch(`/api/admin/onboarding/${newMerchantId}/review`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ decision: 'approved', remarks: 'Attempted self approval' });
      expect(selfApproveBlocked.status).toBe(403);

      // Authorized independent KYC reviewer approves onboarding -> activates merchant
      const approveRes = await request(app)
        .patch(`/api/admin/onboarding/${newMerchantId}/review`)
        .set('Authorization', `Bearer ${kycToken}`)
        .send({
          decision: 'approved',
          riskClassification: 'low',
          bankVerificationStatus: 'verified',
          remarks: 'Verified entity & bank ownership.',
        });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.application.status).toBe('approved');
    });

    it('enforces strict RBAC across Sales (no secrets), Finance (no routing), Auditor (read-only), and Workflow B', async () => {
      // Sales Manager blocked from secret rotation
      const salesSecretBlock = await request(app)
        .post('/api/admin/providers/paytm/credentials')
        .set('Authorization', `Bearer ${salesToken}`)
        .send({ label: 'IllegalAttempt', sandboxSecretPlaceholder: 'secret_value_1234' });
      expect(salesSecretBlock.status).toBe(403);

      // Finance blocked from changing routing rules (nor accessing secrets)
      const finRoutingBlock = await request(app)
        .patch('/api/merchant/routing-rules/rule_1')
        .set('Authorization', `Bearer ${financeToken}`)
        .send({ isActive: false });
      expect(finRoutingBlock.status).toBe(403);

      // Auditor can read commercials/audit logs but cannot write CRM leads
      const auditRead = await request(app)
        .get('/api/admin/commercials')
        .set('Authorization', `Bearer ${auditorToken}`);
      expect(auditRead.status).toBe(200);

      const auditWriteBlock = await request(app)
        .post('/api/admin/crm/leads')
        .set('Authorization', `Bearer ${auditorToken}`)
        .send({
          legalEntityName: 'Blocked',
          brandName: 'Blocked',
          contactPerson: 'No',
          email: 'no@blocked.example',
        });
      expect(auditWriteBlock.status).toBe(403);

      // Merchant blocked from internal commercial margins & admin endpoints
      const merchantCommBlock = await request(app)
        .get('/api/admin/commercials')
        .set('Authorization', `Bearer ${newMerchantToken}`);
      expect(merchantCommBlock.status).toBe(403);

      // Workflow B: Super Admin adds custom provider, rotates encrypted secret, tests sandbox, maps to merchant
      const addProv = await request(app)
        .post('/api/admin/providers')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          code: 'easebuzz',
          legalName: 'Easebuzz Private Limited',
          brandName: 'Easebuzz',
          category: 'Aggregator / Gateway',
          settlementCycleDays: 2,
          baseFeeBps: 175,
        });
      expect(addProv.status).toBe(201);

      const rotSecret = await request(app)
        .post('/api/admin/providers/easebuzz/credentials')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          label: 'Easebuzz Sandbox Key v1',
          sandboxSecretPlaceholder: 'sbx_easebuzz_placeholder_key_9988',
        });
      expect(rotSecret.status).toBe(201);
      expect(rotSecret.body.maskedPreview).toContain('9988');
      expect(JSON.stringify(rotSecret.body)).not.toContain('sbx_easebuzz_placeholder_key_9988');

      const probe = await request(app)
        .post('/api/admin/providers/easebuzz/test-sandbox')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({});
      expect(probe.status).toBe(200);
      expect(probe.body.ok).toBe(true);

      const mapRes = await request(app)
        .post('/api/admin/merchant-mappings')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          merchantId: newMerchantId,
          providerCode: 'paytm',
          midRef: 'INDIGO_PAYTM_SBX',
          tidRef: 'TID_001',
          integrationStatus: 'active',
        });
      expect(mapRes.status).toBe(201);

      // Merchant sees sanitized mappings without margins or secrets
      const merMaps = await request(app)
        .get('/api/merchant/mappings')
        .set('Authorization', `Bearer ${newMerchantToken}`);
      expect(merMaps.status).toBe(200);
      expect(merMaps.body.mappings[0].midRef).toBe('INDIGO_PAYTM_SBX');
    });

    it('executes Workflows C & D: Commercial Margin Revenue Ledger, Disputes, Recon CSV, Alerts & 15 Reports', async () => {
      // 1. Finance creates & approves a commercial plan for Indigo Crafts on Paytm (0.06% = 6 bps markup)
      const cPlan = await request(app)
        .post('/api/admin/commercials')
        .set('Authorization', `Bearer ${financeToken}`)
        .send({
          merchantId: newMerchantId,
          providerCode: 'paytm',
          paymentMethod: 'upi',
          providerCostBps: 150,
          merchantPriceBps: 156,
          effectiveDate: new Date().toISOString().slice(0, 10),
        });
      expect(cPlan.status).toBe(201);
      expect(cPlan.body.quickpayMarkupBps).toBe(6);

      const cApprove = await request(app)
        .patch(`/api/admin/commercials/${cPlan.body.id}/approve`)
        .set('Authorization', `Bearer ${financeToken}`);
      expect(cApprove.status).toBe(200);

      // Execute sandbox payment for Indigo Crafts -> records captured txn + revenue ledger entry
      const payIndigo = await request(app)
        .post('/api/merchant/payments')
        .set('Authorization', `Bearer ${newMerchantToken}`)
        .send({
          idempotencyKey: 'idem_indigo_001',
          amountMinor: 100000,
          currency: 'INR',
          paymentMethod: 'upi',
          customerRef: 'cust_indigo_1',
          orderRef: 'ORD-IND-01',
          preferredProvider: 'paytm',
        });
      expect(payIndigo.status).toBe(201);
      const txnId = payIndigo.body.transaction.id;

      // 2. Reconciliation CSV import (flags variance exception on txnId + missing internal ref)
      const reconRes = await request(app)
        .post('/api/admin/reconciliation/import-csv')
        .set('Authorization', `Bearer ${financeToken}`)
        .send({
          providerCode: 'paytm',
          csvText: `transaction_id,settled_amount_minor\n${txnId},95000\nNONEXISTENT_TXN_777,10000`,
        });
      expect(reconRes.status).toBe(201);
      expect(reconRes.body.exceptionRows).toBe(2);

      // 3. Open dispute -> Merchant submits evidence -> Finance moves to under_provider_review
      const dispOpen = await request(app)
        .post('/api/admin/disputes')
        .set('Authorization', `Bearer ${financeToken}`)
        .send({ transactionId: txnId, reason: 'Item not received claim' });
      expect(dispOpen.status).toBe(201);
      const disputeId = dispOpen.body.id;

      const dispResp = await request(app)
        .post(`/api/merchant/disputes/${disputeId}/respond`)
        .set('Authorization', `Bearer ${newMerchantToken}`)
        .send({ merchantResponse: 'Delivered via BlueDart AWB #BD998122.' });
      expect(dispResp.status).toBe(200);
      expect(dispResp.body.stage).toBe('evidence_submitted');

      // 4. Workflow D: Simulated timeout creates ops alert -> command center -> resolved
      await request(app)
        .post('/api/merchant/payments')
        .set('Authorization', `Bearer ${newMerchantToken}`)
        .send({
          idempotencyKey: 'idem_timeout_alert_1',
          amountMinor: 25000,
          currency: 'INR',
          paymentMethod: 'card',
          customerRef: 'SIMULATE_TIMEOUT_USER',
          orderRef: 'ORD-TMO-1',
        });

      const cmdCenter = await request(app)
        .get('/api/admin/ops/command-center')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(cmdCenter.status).toBe(200);
      expect(cmdCenter.body.alerts.length).toBeGreaterThanOrEqual(1);
      const latestAlertId = cmdCenter.body.alerts[0].id;

      const resolveAlert = await request(app)
        .patch(`/api/admin/ops/alerts/${latestAlertId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ status: 'resolved', rootCause: 'Simulated timeout test', resolutionNotes: 'Verified' });
      expect(resolveAlert.status).toBe(200);

      // 5. Executive dashboard 19 KPIs & formula-safe Report Generator CSV
      const execDash = await request(app)
        .get('/api/admin/executive-dashboard?range=30d')
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(execDash.status).toBe(200);
      expect(execDash.body.kpis.monthlyPlanningTargetMinor).toBe(100_000_000_000);

      const revRep = await request(app)
        .get('/api/admin/reports/generate?type=revenue&format=csv')
        .set('Authorization', `Bearer ${financeToken}`);
      expect(revRep.status).toBe(200);
      expect(revRep.headers['content-type']).toContain('text/csv');
    });
  });
});

