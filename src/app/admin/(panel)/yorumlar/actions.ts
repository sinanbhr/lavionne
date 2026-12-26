"use server";
import { db } from "@/lib/db";
import { adminAction, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";

export const moderateReview = adminAction("reviews", async (fd, { staff }) => {
  const id = str(fd, "id");
  const op = str(fd, "op");
  const reason = str(fd, "reason");
  if (!["PUBLISHED", "REJECTED", "PENDING"].includes(op)) throw new UserError("Geçersiz işlem");
  if (op === "REJECTED" && !reason) throw new UserError("Reddetme gerekçesi zorunlu");
  const before = await db.review.findUniqueOrThrow({ where: { id } });
  await db.review.update({ where: { id }, data: { status: op, rejectReason: op === "REJECTED" ? reason : null, moderatedBy: staff.id, moderatedAt: new Date() } });
  await audit({ staffId: staff.id, action: "review.moderate", entity: "Review", entityId: id, before: { status: before.status }, after: { status: op }, reason: reason || undefined });
  return op === "PUBLISHED" ? "Yorum yayınlandı" : op === "REJECTED" ? "Yorum reddedildi" : "Yorum beklemeye alındı";
});
