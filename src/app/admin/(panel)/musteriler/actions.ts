"use server";
import { db } from "@/lib/db";
import { adminAction, optStr, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { changeCustomerStatus } from "@/lib/services/accounts";
import { revokeAllCustomerSessions } from "@/lib/session";
import { UserError } from "@/lib/errors";
import type { CustomerStatus } from "@prisma/client";

export const setCustomerStatus = adminAction("customers", async (fd, { staff }) => {
  const id = str(fd, "id");
  const to = str(fd, "status") as CustomerStatus;
  if (!["ACTIVE", "PAUSED", "SUSPENDED"].includes(to)) throw new UserError("Geçersiz durum");
  await changeCustomerStatus(id, to, str(fd, "reason"), staff.id);
  return { message: to === "ACTIVE" ? "Hesap yeniden aktifleştirildi" : to === "PAUSED" ? "Hesap duraklatıldı (yeni alışveriş engellendi)" : "Hesap askıya alındı, tüm oturumlar kapatıldı", to: `/admin/musteriler/${id}` };
});

export const saveCustomerNotes = adminAction("customers", async (fd, { staff }) => {
  const id = str(fd, "id");
  const data = { notes: optStr(fd, "notes"), segment: optStr(fd, "segment") };
  await db.customer.update({ where: { id }, data });
  await audit({ staffId: staff.id, action: "customer.notes", entity: "Customer", entityId: id, after: { segment: data.segment } });
  return { message: "Müşteri notları kaydedildi", to: `/admin/musteriler/${id}` };
});

export const revokeSessions = adminAction("customers", async (fd, { staff }) => {
  const id = str(fd, "id");
  await revokeAllCustomerSessions(id);
  await audit({ staffId: staff.id, action: "customer.revoke_sessions", entity: "Customer", entityId: id });
  return { message: "Tüm oturumlar kapatıldı", to: `/admin/musteriler/${id}` };
});
