import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.ts';
import {
  type AuthenticatedRequest,
  requireAuth,
  requirePermission,
  requirePlatformAdmin,
} from '../auth/middleware.ts';
import { writeAuditLog } from '../services/auditService.ts';
import { csvSafeCell, parseCsvText } from '../services/csvService.ts';
import { MERCHANT_CRM_STAGES } from '../../shared/types.ts';

export const crmRouter = Router();

crmRouter.use('/admin/crm', requireAuth, requirePlatformAdmin);

function mapLeadRow(r: Record<string, unknown>) {
  return {
    id: String(r.id),
    legalEntityName: String(r.legal_entity_name),
    brandName: String(r.brand_name),
    websiteUrl: String(r.website_url || ''),
    industry: String(r.industry || ''),
    businessCategory: String(r.business_category || ''),
    entityType: String(r.entity_type || ''),
    registeredAddress: String(r.registered_address || ''),
    operatingAddress: String(r.operating_address || ''),
    registeredState: String(r.registered_state || ''),
    gstin: String(r.gstin || ''),
    pan: String(r.pan || ''),
    cinLlpin: String(r.cin_llpin || ''),
    contactPerson: String(r.contact_person),
    designation: String(r.designation || ''),
    email: String(r.email),
    mobile: String(r.mobile || ''),
    expectedMonthlyGmvMinor: Number(r.expected_monthly_gmv_minor || 0),
    currentGateway: String(r.current_gateway || ''),
    currentSuccessRate: r.current_success_rate !== null ? Number(r.current_success_rate) : null,
    avgTicketSizeMinor: Number(r.avg_ticket_size_minor || 0),
    expectedTxnVolume: Number(r.expected_txn_volume || 0),
    paymentMethodsRequired: JSON.parse(String(r.payment_methods_required_json || '["upi","card"]')),
    integrationType: String(r.integration_type || ''),
    stage: String(r.stage),
    assignedSalesManager: String(r.assigned_sales_manager || ''),
    onboardingOwner: String(r.onboarding_owner || ''),
    leadSource: String(r.lead_source || ''),
    priority: String(r.priority || 'medium'),
    expectedClosureDate: String(r.expected_closure_date || ''),
    nextFollowUpDate: String(r.next_follow_up_date || ''),
    internalRemarks: String(r.internal_remarks || ''),
    linkedMerchantId: r.linked_merchant_id ? String(r.linked_merchant_id) : null,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

crmRouter.get('/admin/crm/leads', requirePermission('crm:read'), (req, res) => {
  const db = getDb();
  const stage = typeof req.query.stage === 'string' ? req.query.stage.trim() : '';
  const priority = typeof req.query.priority === 'string' ? req.query.priority.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';

  const conds: string[] = [];
  const params: string[] = [];
  if (stage && stage !== 'all') {
    conds.push('stage = ?');
    params.push(stage);
  }
  if (priority && priority !== 'all') {
    conds.push('priority = ?');
    params.push(priority);
  }
  if (search) {
    conds.push(
      '(LOWER(legal_entity_name) LIKE ? OR LOWER(brand_name) LIKE ? OR LOWER(email) LIKE ? OR LOWER(gstin) LIKE ?)'
    );
    const pat = `%${search}%`;
    params.push(pat, pat, pat, pat);
  }

  const whereSql = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM merchant_leads ${whereSql} ORDER BY updated_at DESC LIMIT 500`)
    .all(...params) as Array<Record<string, unknown>>;

  res.json({ leads: rows.map(mapLeadRow) });
});

const leadCreateSchema = z.object({
  legalEntityName: z.string().trim().min(2).max(160),
  brandName: z.string().trim().min(2).max(120),
  websiteUrl: z.string().trim().max(240).optional().default(''),
  industry: z.string().trim().max(120).optional().default('D2C & E-Commerce'),
  businessCategory: z.string().trim().max(120).optional().default(''),
  entityType: z.string().trim().max(80).optional().default('Private Limited'),
  registeredState: z.string().trim().max(80).optional().default(''),
  gstin: z.string().trim().max(20).optional().default(''),
  pan: z.string().trim().max(15).optional().default(''),
  contactPerson: z.string().trim().min(2).max(120),
  designation: z.string().trim().max(80).optional().default(''),
  email: z.string().trim().email().max(180),
  mobile: z.string().trim().max(30).optional().default(''),
  expectedMonthlyGmvMinor: z.number().int().min(0).optional().default(0),
  currentGateway: z.string().trim().max(80).optional().default(''),
  avgTicketSizeMinor: z.number().int().min(0).optional().default(0),
  expectedTxnVolume: z.number().int().min(0).optional().default(0),
  paymentMethodsRequired: z.array(z.string()).optional().default(['upi', 'card']),
  integrationType: z.string().trim().max(80).optional().default('API + Checkout'),
  stage: z.enum(MERCHANT_CRM_STAGES).optional().default('Lead created'),
  assignedSalesManager: z.string().trim().max(160).optional().default(''),
  onboardingOwner: z.string().trim().max(160).optional().default(''),
  leadSource: z.string().trim().max(100).optional().default('Direct'),
  priority: z.enum(['low', 'medium', 'high', 'strategic']).optional().default('medium'),
  expectedClosureDate: z.string().trim().max(30).optional().default(''),
  nextFollowUpDate: z.string().trim().max(30).optional().default(''),
  internalRemarks: z.string().trim().max(1000).optional().default(''),
});

crmRouter.post('/admin/crm/leads', requirePermission('crm:write'), (req: AuthenticatedRequest, res) => {
  const parsed = leadCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid merchant lead details.', details: parsed.error.flatten().fieldErrors });
    return;
  }

  const db = getDb();
  const d = parsed.data;
  const emailLower = d.email.toLowerCase();

  // Duplicate detection by email or GSTIN
  const dup = db
    .prepare(
      `SELECT id, brand_name, email FROM merchant_leads
       WHERE LOWER(email) = ? OR (? != '' AND UPPER(gstin) = UPPER(?))
       LIMIT 1`
    )
    .get(emailLower, d.gstin, d.gstin) as { id: string; brand_name: string; email: string } | undefined;

  if (dup) {
    res.status(409).json({
      error: `Duplicate merchant detected: "${dup.brand_name}" (${dup.email}) already exists in CRM.`,
      duplicateLeadId: dup.id,
    });
    return;
  }

  const id = `lead_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO merchant_leads
      (id, legal_entity_name, brand_name, website_url, industry, business_category, entity_type, registered_state, gstin, pan, contact_person, designation, email, mobile, expected_monthly_gmv_minor, current_gateway, avg_ticket_size_minor, expected_txn_volume, payment_methods_required_json, integration_type, stage, assigned_sales_manager, onboarding_owner, lead_source, priority, expected_closure_date, next_follow_up_date, internal_remarks, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    d.legalEntityName,
    d.brandName,
    d.websiteUrl,
    d.industry,
    d.businessCategory,
    d.entityType,
    d.registeredState,
    d.gstin.toUpperCase(),
    d.pan.toUpperCase(),
    d.contactPerson,
    d.designation,
    emailLower,
    d.mobile,
    d.expectedMonthlyGmvMinor,
    d.currentGateway,
    d.avgTicketSizeMinor,
    d.expectedTxnVolume,
    JSON.stringify(d.paymentMethodsRequired),
    d.integrationType,
    d.stage,
    d.assignedSalesManager || req.user!.email,
    d.onboardingOwner,
    d.leadSource,
    d.priority,
    d.expectedClosureDate,
    d.nextFollowUpDate,
    d.internalRemarks,
    now,
    now
  );

  db.prepare(
    `INSERT INTO lead_activities (id, lead_id, activity_type, summary, actor_email, next_reminder_date, created_at)
     VALUES (?, ?, 'stage_change', ?, ?, ?, ?)`
  ).run(`act_${crypto.randomBytes(6).toString('hex')}`, id, `Lead created at stage "${d.stage}"`, req.user!.email, d.nextFollowUpDate, now);

  writeAuditLog({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleCode,
    action: 'crm.lead_created',
    entityType: 'merchant_lead',
    entityId: id,
    details: { brandName: d.brandName, stage: d.stage },
    ipAddress: req.ip || '',
  });

  const saved = db.prepare('SELECT * FROM merchant_leads WHERE id = ?').get(id) as Record<string, unknown>;
  res.status(201).json({ lead: mapLeadRow(saved) });
});

crmRouter.patch('/admin/crm/leads/:id', requirePermission('crm:write'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    stage: z.enum(MERCHANT_CRM_STAGES).optional(),
    priority: z.enum(['low', 'medium', 'high', 'strategic']).optional(),
    assignedSalesManager: z.string().trim().max(160).optional(),
    onboardingOwner: z.string().trim().max(160).optional(),
    nextFollowUpDate: z.string().trim().max(30).optional(),
    internalRemarks: z.string().trim().max(1000).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid lead update.' });
    return;
  }

  const db = getDb();
  const current = db.prepare('SELECT * FROM merchant_leads WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!current) {
    res.status(404).json({ error: 'Merchant lead not found.' });
    return;
  }

  const now = new Date().toISOString();
  const nextStage = parsed.data.stage ?? String(current.stage);

  db.prepare(
    `UPDATE merchant_leads
     SET stage = ?, priority = ?, assigned_sales_manager = ?, onboarding_owner = ?, next_follow_up_date = ?, internal_remarks = ?, updated_at = ?
     WHERE id = ?`
  ).run(
    nextStage,
    parsed.data.priority ?? String(current.priority),
    parsed.data.assignedSalesManager ?? String(current.assigned_sales_manager),
    parsed.data.onboardingOwner ?? String(current.onboarding_owner),
    parsed.data.nextFollowUpDate ?? String(current.next_follow_up_date),
    parsed.data.internalRemarks ?? String(current.internal_remarks),
    now,
    String(req.params.id)
  );

  if (parsed.data.stage && parsed.data.stage !== String(current.stage)) {
    db.prepare(
      `INSERT INTO lead_activities (id, lead_id, activity_type, summary, actor_email, next_reminder_date, created_at)
       VALUES (?, ?, 'stage_change', ?, ?, ?, ?)`
    ).run(
      `act_${crypto.randomBytes(6).toString('hex')}`,
      String(req.params.id),
      `Stage moved from "${current.stage}" to "${nextStage}"`,
      req.user!.email,
      parsed.data.nextFollowUpDate ?? '',
      now
    );
  }

  writeAuditLog({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleCode,
    action: 'crm.lead_updated',
    entityType: 'merchant_lead',
    entityId: String(req.params.id),
    details: parsed.data,
    ipAddress: req.ip || '',
  });

  const updated = db.prepare('SELECT * FROM merchant_leads WHERE id = ?').get(req.params.id) as Record<string, unknown>;
  res.json({ lead: mapLeadRow(updated) });
});

crmRouter.post('/admin/crm/leads/import-csv', requirePermission('crm:write'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    csvText: z.string().min(5).max(500_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide CSV text payload (max 500KB).' });
    return;
  }

  const { rows } = parseCsvText(parsed.data.csvText);
  if (rows.length === 0) {
    res.status(400).json({ error: 'No data rows found in CSV.' });
    return;
  }

  const db = getDb();
  const now = new Date().toISOString();
  let importedCount = 0;
  const skippedDuplicates: Array<{ row: number; email: string; reason: string }> = [];
  const invalidRows: Array<{ row: number; reason: string }> = [];

  const checkDupStmt = db.prepare(
    `SELECT id FROM merchant_leads WHERE LOWER(email) = ? OR (? != '' AND UPPER(gstin) = UPPER(?)) LIMIT 1`
  );
  const insertStmt = db.prepare(
    `INSERT INTO merchant_leads
      (id, legal_entity_name, brand_name, website_url, industry, registered_state, gstin, contact_person, email, mobile, expected_monthly_gmv_minor, current_gateway, stage, assigned_sales_manager, lead_source, priority, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Prospect identified', ?, 'Founder DB CSV Import', 'medium', ?, ?)`
  );

  rows.forEach((row, index) => {
    const rowNum = index + 2;
    const email = (row.email || row.work_email || '').trim().toLowerCase();
    const brandName = (row.brand_name || row.company_name || row.merchant || '').trim();
    const legalName = (row.legal_entity_name || brandName).trim();
    const contactPerson = (row.contact_person || row.contact_name || 'Primary Contact').trim();
    const gstin = (row.gstin || '').trim().toUpperCase();

    if (!email || !email.includes('@') || !brandName) {
      invalidRows.push({ row: rowNum, reason: 'Missing valid email or brand_name/company_name.' });
      return;
    }

    const existing = checkDupStmt.get(email, gstin, gstin);
    if (existing) {
      skippedDuplicates.push({ row: rowNum, email, reason: 'Duplicate email or GSTIN already in CRM.' });
      return;
    }

    const gmvMajor = Number(row.expected_monthly_gmv_inr || row.monthly_gmv || 0);
    const gmvMinor = Number.isFinite(gmvMajor) && gmvMajor > 0 ? Math.round(gmvMajor * 100) : 0;

    insertStmt.run(
      `lead_${crypto.randomBytes(6).toString('hex')}`,
      legalName,
      brandName,
      (row.website || row.website_url || '').trim(),
      (row.industry || 'D2C & E-Commerce').trim(),
      (row.state || row.registered_state || '').trim(),
      gstin,
      contactPerson,
      email,
      (row.mobile || row.phone || '').trim(),
      gmvMinor,
      (row.current_gateway || '').trim(),
      req.user!.email,
      now,
      now
    );
    importedCount += 1;
  });

  writeAuditLog({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleCode,
    action: 'crm.csv_bulk_imported',
    entityType: 'merchant_lead',
    entityId: 'bulk_import',
    details: { totalRows: rows.length, importedCount, skippedDuplicates: skippedDuplicates.length, invalidRows: invalidRows.length },
    ipAddress: req.ip || '',
  });

  res.status(201).json({
    totalRows: rows.length,
    importedCount,
    skippedDuplicates,
    invalidRows,
  });
});

crmRouter.get('/admin/crm/leads/export', requirePermission('crm:read'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM merchant_leads ORDER BY created_at DESC').all() as Array<
    Record<string, unknown>
  >;

  const headers = [
    'id', 'legal_entity_name', 'brand_name', 'industry', 'stage', 'contact_person', 'email',
    'gstin', 'expected_monthly_gmv_minor', 'current_gateway', 'assigned_sales_manager', 'priority',
  ];
  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(headers.map((h) => csvSafeCell(r[h])).join(','));
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="quickpay-crm-leads.csv"');
  res.send(lines.join('\n'));
});

crmRouter.get('/admin/crm/leads/:id/activities', requirePermission('crm:read'), (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM lead_activities WHERE lead_id = ? ORDER BY created_at DESC')
    .all(req.params.id) as Array<Record<string, unknown>>;
  res.json({
    activities: rows.map((r) => ({
      id: r.id,
      leadId: r.lead_id,
      activityType: r.activity_type,
      summary: r.summary,
      actorEmail: r.actor_email,
      nextReminderDate: r.next_reminder_date,
      createdAt: r.created_at,
    })),
  });
});

crmRouter.post('/admin/crm/leads/:id/activities', requirePermission('crm:write'), (req: AuthenticatedRequest, res) => {
  const schema = z.object({
    activityType: z.enum(['call', 'meeting', 'email', 'proposal', 'note']),
    summary: z.string().trim().min(3).max(500),
    nextReminderDate: z.string().trim().max(30).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Provide activityType and summary.' });
    return;
  }

  const db = getDb();
  const id = `act_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO lead_activities (id, lead_id, activity_type, summary, actor_email, next_reminder_date, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, String(req.params.id), parsed.data.activityType, parsed.data.summary, req.user!.email, parsed.data.nextReminderDate, now);

  res.status(201).json({ id, createdAt: now });
});

crmRouter.get('/admin/crm/targets', requirePermission('crm:read'), (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM sales_targets ORDER BY updated_at DESC').all() as Array<
    Record<string, unknown>
  >;
  res.json({
    targets: rows.map((t) => ({
      id: t.id,
      ownerEmail: t.owner_email,
      ownerName: t.owner_name,
      periodLabel: t.period_label,
      targetMerchants: Number(t.target_merchants),
      targetGmvMinor: Number(t.target_gmv_minor),
      achievedMerchants: Number(t.achieved_merchants),
      achievedGmvMinor: Number(t.achieved_gmv_minor),
      updatedAt: t.updated_at,
    })),
  });
});
