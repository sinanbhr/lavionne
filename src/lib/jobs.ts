import type { Prisma } from "@prisma/client";
import { db } from "./db";

type Tx = Prisma.TransactionClient;

/** Kalıcı iş kuyruğu: PostgreSQL `Job` tablosu. Worker: scripts/worker.ts */
export async function enqueue(type: string, payload: Record<string, unknown>, opts: { dedupeKey?: string; runAt?: Date; maxAttempts?: number } = {}, tx: Tx = db) {
  if (opts.dedupeKey) {
    const existing = await tx.job.findUnique({ where: { dedupeKey: opts.dedupeKey } });
    if (existing) return existing;
  }
  return tx.job.create({
    data: { type, payload: payload as Prisma.InputJsonValue, dedupeKey: opts.dedupeKey, runAt: opts.runAt ?? new Date(), maxAttempts: opts.maxAttempts ?? 6 },
  });
}

/** Üstel geri çekilme: 30sn, 2dk, 8dk, 32dk ... (en fazla 6 saat) */
export function backoffMs(attempt: number): number {
  return Math.min(30_000 * 4 ** Math.max(0, attempt - 1), 6 * 3600_000);
}

export async function claimJobs(limit = 10) {
  return db.$queryRaw<{ id: string; type: string; payload: Prisma.JsonValue; attempts: number; maxAttempts: number }[]>`
    UPDATE "Job" SET "status"='RUNNING', "lockedAt"=now(), "attempts"="attempts"+1, "updatedAt"=now()
    WHERE "id" IN (
      SELECT "id" FROM "Job"
      WHERE ("status"='PENDING' AND "runAt"<=now()) OR ("status"='RUNNING' AND "lockedAt" < now() - interval '10 minutes')
      ORDER BY "runAt" LIMIT ${limit} FOR UPDATE SKIP LOCKED
    ) RETURNING "id","type","payload","attempts","maxAttempts"`;
}

export async function completeJob(id: string) {
  await db.job.update({ where: { id }, data: { status: "DONE", lockedAt: null, lastError: null } });
}

export async function failJob(id: string, attempts: number, maxAttempts: number, error: string) {
  const dead = attempts >= maxAttempts;
  await db.job.update({
    where: { id },
    data: { status: dead ? "DEAD" : "PENDING", lockedAt: null, lastError: error.slice(0, 2000), runAt: new Date(Date.now() + backoffMs(attempts)) },
  });
}
