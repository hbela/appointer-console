import { prisma } from "./prisma.js";

/**
 * Record a mutation in the audit log (PRD §5.7). Written for every mutation;
 * cheap, and the only way to reconstruct "who changed this". Never throws into the
 * caller — an audit-write failure must not fail the underlying operation.
 */
export async function audit(params: {
  actorId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  meta?: Record<string, unknown>;
}): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: params.actorId,
        action: params.action,
        entity: params.entity,
        entityId: params.entityId ?? null,
        meta: (params.meta ?? {}) as object,
      },
    });
  } catch (err) {
    console.error("audit log write failed", err);
  }
}
