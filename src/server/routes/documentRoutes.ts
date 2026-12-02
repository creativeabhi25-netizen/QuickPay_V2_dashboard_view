import crypto from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/client.ts';
import {
  type AuthenticatedRequest,
  requireAnyPermission,
  requireAuth,
  requirePermission,
  requirePlatformAdmin,
  resolveScopedMerchantId,
} from '../auth/middleware.ts';
import { writeAuditLog } from '../services/auditService.ts';
import {
  readVaultFileDecrypted,
  validateAndStoreVaultFile,
} from '../services/vaultService.ts';

export const documentRouter = Router();

function mapDocRow(d: Record<string, unknown>) {
  return {
    id: String(d.id),
    scope: String(d.scope),
    ownerType: String(d.owner_type),
    ownerId: String(d.owner_id),
    docType: String(d.doc_type),
    fileName: String(d.file_name),
    mimeType: String(d.mime_type),
    fileSizeBytes: Number(d.file_size_bytes),
    checksumSha256: String(d.checksum_sha256),
    versionNumber: Number(d.version_number),
    status: String(d.status),
    malwareScanStatus: String(d.malware_scan_status),
    retentionDays: Number(d.retention_days),
    expiryDate: d.expiry_date ? String(d.expiry_date) : null,
    uploadedByEmail: String(d.uploaded_by_email),
    verificationOwnerEmail: d.verification_owner_email ? String(d.verification_owner_email) : null,
    reviewRemarks: String(d.review_remarks || ''),
    rejectionReason: String(d.rejection_reason || ''),
    reviewedAt: d.reviewed_at ? String(d.reviewed_at) : null,
    createdAt: String(d.created_at),
  };
}

const uploadDocSchema = z.object({
  scope: z
    .enum([
      'merchant_kyc',
      'provider_agreement',
      'commercial_annexure',
      'technical_doc',
      'dispute_evidence',
      'settlement_report',
      'reconciliation_file',
      'internal_doc',
    ])
    .default('merchant_kyc'),
  ownerType: z.enum(['merchant', 'provider', 'dispute', 'platform']).default('merchant'),
  ownerId: z.string().trim().min(2).max(120).optional(),
  docType: z.string().trim().min(2).max(120),
  fileName: z.string().trim().min(3).max(180),
  mimeType: z.string().trim().min(3).max(100),
  contentBase64: z.string().min(4),
  expiryDate: z.string().trim().max(30).nullable().optional(),
});

// Merchant document listing & upload (strict tenant isolation)
documentRouter.get(
  '/merchant/documents',
  requireAuth,
  requirePermission('merchant:read'),
  (req: AuthenticatedRequest, res) => {
    const reqMerId = typeof req.query.merchantId === 'string' ? req.query.merchantId.trim() : undefined;
    const merchantId = resolveScopedMerchantId(req, res, reqMerId);
    if (!merchantId) return;

    const db = getDb();
    const rows = db
      .prepare(
        `SELECT * FROM documents
         WHERE (owner_type = 'merchant' AND owner_id = ?)
            OR (owner_type = 'dispute' AND owner_id IN (SELECT id FROM disputes WHERE merchant_id = ?))
         ORDER BY created_at DESC`
      )
      .all(merchantId, merchantId) as Array<Record<string, unknown>>;

    res.json({ documents: rows.map(mapDocRow) });
  }
);

documentRouter.post(
  '/merchant/documents',
  requireAuth,
  requireAnyPermission(['documents:write', 'profile:write', 'disputes:write']),
  (req: AuthenticatedRequest, res) => {
    const reqMerId = typeof req.query.merchantId === 'string' ? req.query.merchantId.trim() : undefined;
    const merchantId = resolveScopedMerchantId(req, res, reqMerId);
    if (!merchantId) return;

    const parsed = uploadDocSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid document payload.' });
      return;
    }

    const d = parsed.data;
    if (!['merchant_kyc', 'dispute_evidence'].includes(d.scope)) {
      res.status(403).json({ error: 'Merchants may only upload KYC documents or dispute evidence.' });
      return;
    }

    const stored = validateAndStoreVaultFile({
      fileName: d.fileName,
      mimeType: d.mimeType,
      contentBase64: d.contentBase64,
    });
    if (stored.ok === false) {
      res.status(400).json({ error: stored.error });
      return;
    }

    const db = getDb();
    const targetOwnerId = d.ownerType === 'dispute' && d.ownerId ? d.ownerId : merchantId;
    const targetOwnerType = d.ownerType === 'dispute' ? 'dispute' : 'merchant';

    const prevVerRow = db
      .prepare(
        `SELECT COALESCE(MAX(version_number), 0) as max_ver
         FROM documents WHERE owner_type = ? AND owner_id = ? AND doc_type = ?`
      )
      .get(targetOwnerType, targetOwnerId, d.docType) as { max_ver: number };

    const id = `doc_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO documents
        (id, scope, owner_type, owner_id, doc_type, file_name, mime_type, file_size_bytes, storage_path, checksum_sha256, version_number, status, malware_scan_status, expiry_date, uploaded_by_user_id, uploaded_by_email, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', 'clean_simulated', ?, ?, ?, ?)`
    ).run(
      id,
      d.scope,
      targetOwnerType,
      targetOwnerId,
      d.docType,
      stored.safeFileName,
      stored.mimeType,
      stored.sizeBytes,
      stored.storageRelPath,
      stored.checksumSha256,
      prevVerRow.max_ver + 1,
      d.expiryDate ?? null,
      req.user!.id,
      req.user!.email,
      now
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId,
      action: 'document.uploaded',
      entityType: 'document',
      entityId: id,
      details: { docType: d.docType, version: prevVerRow.max_ver + 1, sizeBytes: stored.sizeBytes },
      ipAddress: req.ip || '',
    });

    const saved = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ document: mapDocRow(saved) });
  }
);

// Platform Central Document Vault
documentRouter.get(
  '/admin/documents',
  requireAuth,
  requirePlatformAdmin,
  requireAnyPermission(['onboarding:read', 'providers:read', 'audit:read', 'finance:read']),
  (req, res) => {
    const db = getDb();
    const scope = typeof req.query.scope === 'string' ? req.query.scope.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const conds: string[] = [];
    const params: string[] = [];
    if (scope && scope !== 'all') {
      conds.push('scope = ?');
      params.push(scope);
    }
    if (status && status !== 'all') {
      conds.push('status = ?');
      params.push(status);
    }
    const whereSql = conds.length ? `WHERE ${conds.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT * FROM documents ${whereSql} ORDER BY created_at DESC LIMIT 200`)
      .all(...params) as Array<Record<string, unknown>>;

    res.json({ documents: rows.map(mapDocRow) });
  }
);

documentRouter.post(
  '/admin/documents',
  requireAuth,
  requirePlatformAdmin,
  requireAnyPermission(['onboarding:write', 'providers:write', 'finance:write', 'documents:write']),
  (req: AuthenticatedRequest, res) => {
    const parsed = uploadDocSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid document payload.' });
      return;
    }

    const d = parsed.data;
    const stored = validateAndStoreVaultFile({
      fileName: d.fileName,
      mimeType: d.mimeType,
      contentBase64: d.contentBase64,
    });
    if (stored.ok === false) {
      res.status(400).json({ error: stored.error });
      return;
    }

    const db = getDb();
    const ownerId = d.ownerId || 'platform';
    const prevVerRow = db
      .prepare(
        `SELECT COALESCE(MAX(version_number), 0) as max_ver
         FROM documents WHERE owner_type = ? AND owner_id = ? AND doc_type = ?`
      )
      .get(d.ownerType, ownerId, d.docType) as { max_ver: number };

    const id = `doc_${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO documents
        (id, scope, owner_type, owner_id, doc_type, file_name, mime_type, file_size_bytes, storage_path, checksum_sha256, version_number, status, malware_scan_status, expiry_date, uploaded_by_user_id, uploaded_by_email, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', 'clean_simulated', ?, ?, ?, ?)`
    ).run(
      id,
      d.scope,
      d.ownerType,
      ownerId,
      d.docType,
      stored.safeFileName,
      stored.mimeType,
      stored.sizeBytes,
      stored.storageRelPath,
      stored.checksumSha256,
      prevVerRow.max_ver + 1,
      d.expiryDate ?? null,
      req.user!.id,
      req.user!.email,
      now
    );

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      action: 'admin.document_uploaded',
      entityType: 'document',
      entityId: id,
      details: { scope: d.scope, ownerType: d.ownerType, ownerId, docType: d.docType },
      ipAddress: req.ip || '',
    });

    const saved = db.prepare('SELECT * FROM documents WHERE id = ?').get(id) as Record<string, unknown>;
    res.status(201).json({ document: mapDocRow(saved) });
  }
);

documentRouter.patch(
  '/admin/documents/:id/review',
  requireAuth,
  requirePlatformAdmin,
  requireAnyPermission(['kyc:review', 'onboarding:write', 'providers:write']),
  (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      status: z.enum(['under_review', 'accepted', 'rejected', 'reupload_required', 'expired']),
      reviewRemarks: z.string().trim().max(500).optional().default(''),
      rejectionReason: z.string().trim().max(500).optional().default(''),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid document review payload.' });
      return;
    }

    const db = getDb();
    const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!doc) {
      res.status(404).json({ error: 'Document not found.' });
      return;
    }

    const now = new Date().toISOString();
    db.prepare(
      `UPDATE documents
       SET status = ?, verification_owner_email = ?, review_remarks = ?, rejection_reason = ?, reviewed_at = ?
       WHERE id = ?`
    ).run(
      parsed.data.status,
      req.user!.email,
      parsed.data.reviewRemarks,
      parsed.data.rejectionReason,
      now,
      String(req.params.id)
    );

    if (
      doc.owner_type === 'merchant' &&
      (parsed.data.status === 'rejected' || parsed.data.status === 'reupload_required' || parsed.data.status === 'accepted')
    ) {
      db.prepare(
        `INSERT INTO notifications (id, recipient_scope, merchant_id, category, title, body, delivery_channel, created_at)
         VALUES (?, 'merchant', ?, 'document_review', ?, ?, 'in_app_simulated', ?)`
      ).run(
        `notif_${crypto.randomBytes(6).toString('hex')}`,
        String(doc.owner_id),
        `Document ${parsed.data.status.replace('_', ' ')}: ${doc.doc_type}`,
        parsed.data.rejectionReason || parsed.data.reviewRemarks || 'Verification status updated.',
        now
      );
    }

    writeAuditLog({
      actorUserId: req.user!.id,
      actorEmail: req.user!.email,
      actorRole: req.user!.roleCode,
      merchantId: doc.owner_type === 'merchant' ? String(doc.owner_id) : null,
      action: `document.${parsed.data.status}`,
      entityType: 'document',
      entityId: String(req.params.id),
      details: { status: parsed.data.status, rejectionReason: parsed.data.rejectionReason },
      ipAddress: req.ip || '',
    });

    const updated = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id) as Record<string, unknown>;
    res.json({ document: mapDocRow(updated) });
  }
);

documentRouter.get('/documents/:id/download', requireAuth, (req: AuthenticatedRequest, res) => {
  const db = getDb();
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.id) as
    | Record<string, unknown>
    | undefined;
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }

  // Tenant isolation check
  if (!req.user!.isPlatformAdmin) {
    const ownerId = String(doc.owner_id);
    const ownerType = String(doc.owner_type);
    const allowedMerchant =
      (ownerType === 'merchant' && ownerId === req.user!.merchantId) ||
      (ownerType === 'dispute' &&
        Boolean(
          db
            .prepare('SELECT id FROM disputes WHERE id = ? AND merchant_id = ?')
            .get(ownerId, req.user!.merchantId)
        ));
    if (!allowedMerchant) {
      res.status(403).json({ error: 'Access denied to document outside your merchant workspace.' });
      return;
    }
  }

  const buf = readVaultFileDecrypted(String(doc.storage_path));
  if (!buf) {
    res.status(404).json({ error: 'Encrypted vault object not found on storage.' });
    return;
  }

  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO document_download_logs (id, document_id, actor_user_id, actor_email, actor_role, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(`ddl_${crypto.randomBytes(6).toString('hex')}`, String(doc.id), req.user!.id, req.user!.email, req.user!.roleCode, req.ip || '', now);

  writeAuditLog({
    actorUserId: req.user!.id,
    actorEmail: req.user!.email,
    actorRole: req.user!.roleCode,
    merchantId: doc.owner_type === 'merchant' ? String(doc.owner_id) : null,
    action: 'document.downloaded',
    entityType: 'document',
    entityId: String(doc.id),
    ipAddress: req.ip || '',
  });

  res.setHeader('Content-Type', String(doc.mime_type));
  res.setHeader('Content-Disposition', `attachment; filename="${String(doc.file_name)}"`);
  res.send(buf);
});
