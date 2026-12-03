import type { Pool, PoolClient } from 'pg';
import { pool } from '../config/database.js';

type Queryable = Pool | PoolClient;

export async function createAuditLog(
  params: {
    actorUserId: string | null;
    action: string;
    entityType: string;
    entityId: string;
    metadata?: Record<string, unknown>;
  },
  db: Queryable = pool,
): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5::jsonb)`,
    [
      params.actorUserId,
      params.action,
      params.entityType,
      params.entityId,
      JSON.stringify(params.metadata ?? {}),
    ],
  );
}

export interface AuditLogRecord {
  id: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata: Record<string, unknown>;
  createdAt: string;
}

interface AuditLogRow {
  id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
}

export async function listAuditLogs(
  filters: {
    actorUserId?: string;
    action?: string;
    page: number;
    limit: number;
  },
  db: Queryable = pool,
): Promise<{ items: AuditLogRecord[]; total: number }> {
  const conditions: string[] = [];
  const values: unknown[] = [];

  if (filters.actorUserId !== undefined) {
    values.push(filters.actorUserId);
    conditions.push(`actor_user_id = $${values.length}`);
  }

  if (filters.action !== undefined && filters.action.length > 0) {
    values.push(filters.action);
    conditions.push(`action = $${values.length}`);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const countRes = await db.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM audit_logs ${whereClause}`,
    values,
  );
  const total = countRes.rows[0]?.total ?? 0;

  const offset = (filters.page - 1) * filters.limit;
  const listValues = [...values, filters.limit, offset];
  const limitParam = `$${values.length + 1}`;
  const offsetParam = `$${values.length + 2}`;

  const rowsRes = await db.query<AuditLogRow>(
    `SELECT id, actor_user_id, action, entity_type, entity_id, metadata, created_at
     FROM audit_logs
     ${whereClause}
     ORDER BY created_at DESC, id DESC
     LIMIT ${limitParam} OFFSET ${offsetParam}`,
    listValues,
  );

  return {
    items: rowsRes.rows.map((row) => ({
      id: row.id,
      actorUserId: row.actor_user_id,
      action: row.action,
      entityType: row.entity_type,
      entityId: row.entity_id,
      metadata: row.metadata ?? {},
      createdAt: row.created_at.toISOString(),
    })),
    total,
  };
}
