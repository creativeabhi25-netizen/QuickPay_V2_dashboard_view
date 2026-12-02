import crypto from 'node:crypto';
import { getDb } from '../db/client.ts';

export interface AuditInput {
  actorUserId: string | null;
  actorEmail: string;
  actorRole: string;
  merchantId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
}

export function writeAuditLog(input: AuditInput): void {
  const db = getDb();
  const id = `aud_${crypto.randomBytes(8).toString('hex')}`;
  db.prepare(
    `INSERT INTO audit_logs
      (id, actor_user_id, actor_email, actor_role, merchant_id, action, entity_type, entity_id, details_json, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.actorUserId,
    input.actorEmail,
    input.actorRole,
    input.merchantId ?? null,
    input.action,
    input.entityType,
    input.entityId,
    JSON.stringify(input.details ?? {}),
    input.ipAddress ?? '',
    new Date().toISOString()
  );
}
