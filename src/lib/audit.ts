import type { Prisma } from "@prisma/client";
import { db } from "./db";

type Tx = Prisma.TransactionClient;

export async function audit(
  input: {
    staffId?: string | null; actorType?: "staff" | "customer" | "system" | "webhook";
    action: string; entity: string; entityId?: string | null;
    before?: unknown; after?: unknown; reason?: string | null; ip?: string | null;
  },
  tx: Tx = db,
) {
  await tx.auditLog.create({
    data: {
      staffId: input.staffId ?? null,
      actorType: input.actorType ?? (input.staffId ? "staff" : "system"),
      action: input.action, entity: input.entity, entityId: input.entityId ?? null,
      before: input.before === undefined ? undefined : (JSON.parse(JSON.stringify(input.before)) as Prisma.InputJsonValue),
      after: input.after === undefined ? undefined : (JSON.parse(JSON.stringify(input.after)) as Prisma.InputJsonValue),
      reason: input.reason ?? null, ip: input.ip ?? null,
    },
  });
}
