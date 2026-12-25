import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from './schema';
import { auditLogs } from './schema';

type Executor = Pick<PostgresJsDatabase<typeof schema>, 'insert'>;

export type AuditInput = {
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeData?: Record<string, unknown> | null;
  afterData?: Record<string, unknown> | null;
};

// Pass the transaction client so the audit row commits or rolls back with the action.
// Never include passwords, tokens, secrets, or Senior/PWD ID numbers in the data objects.
export async function writeAudit(executor: Executor, input: AuditInput) {
  await executor.insert(auditLogs).values({
    actorId: input.actorId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    beforeData: input.beforeData ?? null,
    afterData: input.afterData ?? null,
  });
}
