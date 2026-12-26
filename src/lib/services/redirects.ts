import type { Prisma } from "@prisma/client";
import { db } from "../db";

type Tx = Prisma.TransactionClient;

/**
 * Slug değişiminde otomatik 301. Zincir/döngü önlenir: eski hedefe işaret eden tüm yönlendirmeler yeni hedefe güncellenir,
 * yeni yol için var olan yönlendirme silinir (aksi halde döngü oluşurdu).
 */
export async function addRedirect(fromPath: string, toPath: string, auto = true, tx: Tx = db) {
  if (fromPath === toPath) return;
  await tx.redirect.deleteMany({ where: { fromPath: toPath } });
  await tx.redirect.updateMany({ where: { toPath: fromPath }, data: { toPath } });
  await tx.redirect.upsert({ where: { fromPath }, create: { fromPath, toPath, auto, statusCode: 301 }, update: { toPath, auto } });
  await tx.goneUrl.deleteMany({ where: { path: toPath } });
}

export function normalizePath(p: string): string {
  const u = p.trim().replace(/^https?:\/\/[^/]+/i, "");
  const withSlash = u.startsWith("/") ? u : `/${u}`;
  return withSlash.length > 1 ? withSlash.replace(/\/+$/, "") : withSlash;
}
