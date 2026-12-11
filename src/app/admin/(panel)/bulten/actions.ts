"use server";
import { db } from "@/lib/db";
import { adminAction, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";

export const unsubscribe = adminAction("marketing", async (fd, { staff }) => {
  const id = str(fd, "id");
  await db.newsletterSubscriber.update({ where: { id }, data: { status: "UNSUBSCRIBED", unsubscribedAt: new Date() } });
  await audit({ staffId: staff.id, action: "newsletter.unsubscribe", entity: "NewsletterSubscriber", entityId: id });
  return "Abonelik sonlandırıldı";
});
