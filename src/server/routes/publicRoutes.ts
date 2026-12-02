import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.ts';
import { createRateLimiter } from '../middleware/rateLimit.ts';

export const publicRouter = Router();

const leadLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  keyPrefix: 'public_lead',
});

const earlyAccessSchema = z.object({
  companyName: z.string().trim().min(2).max(120),
  contactName: z.string().trim().min(2).max(120),
  workEmail: z.string().trim().email().max(180),
  businessSegment: z.enum([
    'D2C & E-Commerce',
    'Startup / Digital-First',
    'NBFC & Financial Services',
    'Enterprise Merchant',
  ]),
  monthlyVolumeBand: z.enum([
    'Under INR 50L / mo (Sandbox)',
    'INR 50L - 5Cr / mo',
    'INR 5Cr - 25Cr / mo',
    'INR 25Cr+ / mo',
  ]),
  currentProviders: z.string().trim().max(240).optional().default(''),
  notes: z.string().trim().max(1000).optional().default(''),
});

const contactSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  workEmail: z.string().trim().email().max(180),
  companyName: z.string().trim().min(2).max(120),
  topic: z.enum([
    'Platform Architecture',
    'Sandbox Evaluation',
    'Provider Partnership',
    'Security & Compliance',
    'General Inquiry',
  ]),
  message: z.string().trim().min(10).max(2000),
});

publicRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'quickpay-platform',
    mode: 'sandbox',
    timestamp: new Date().toISOString(),
  });
});

publicRouter.get('/public/providers', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, code, display_name, category, adapter_status, supported_methods_json,
              supported_currencies_json, base_fee_bps, description
       FROM payment_providers ORDER BY display_name ASC`
    )
    .all() as Array<Record<string, unknown>>;

  res.json({
    providers: rows.map((r) => ({
      id: r.id,
      code: r.code,
      displayName: r.display_name,
      category: r.category,
      adapterStatus: r.adapter_status,
      supportedMethods: JSON.parse(String(r.supported_methods_json)),
      supportedCurrencies: JSON.parse(String(r.supported_currencies_json)),
      baseFeeBps: r.base_fee_bps,
      description: r.description,
    })),
  });
});

publicRouter.post('/public/early-access', leadLimiter, (req, res) => {
  const parsed = earlyAccessSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please check the highlighted form fields.',
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const db = getDb();
  const id = `ear_${crypto.randomBytes(7).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO early_access_requests
      (id, company_name, contact_name, work_email, business_segment, monthly_volume_band, current_providers, notes, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?)`
  ).run(
    id,
    parsed.data.companyName,
    parsed.data.contactName,
    parsed.data.workEmail.toLowerCase(),
    parsed.data.businessSegment,
    parsed.data.monthlyVolumeBand,
    parsed.data.currentProviders,
    parsed.data.notes,
    now
  );

  res.status(201).json({
    id,
    message: 'Early access request recorded. Our onboarding team will review your sandbox workspace request.',
  });
});

publicRouter.post('/public/contact', leadLimiter, (req, res) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please provide valid contact details and a message of at least 10 characters.',
      details: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const db = getDb();
  const id = `inq_${crypto.randomBytes(7).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO contact_inquiries (id, full_name, work_email, company_name, topic, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    parsed.data.fullName,
    parsed.data.workEmail.toLowerCase(),
    parsed.data.companyName,
    parsed.data.topic,
    parsed.data.message,
    now
  );

  res.status(201).json({
    id,
    message: 'Inquiry received. Thank you for contacting QUICKPAY.',
  });
});
