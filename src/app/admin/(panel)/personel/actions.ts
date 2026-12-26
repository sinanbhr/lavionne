"use server";
import { db } from "@/lib/db";
import { adminAction, bool, kurus, optStr, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";

export const saveBenefit = adminAction("staff-benefits", async (fd, { staff }) => {
  const email = str(fd, "email").toLowerCase();
  const c = await db.customer.findUnique({ where: { email } });
  if (!c) throw new UserError("Bu e-postayla kayıtlı müşteri hesabı yok. Personel önce mağazada hesap açmalı.");
  const pct = Number(str(fd, "discount").replace(",", "."));
  if (!(pct > 0 && pct <= 50)) throw new UserError("İndirim %1–50 arasında olmalı");
  const limit = kurus(fd, "monthlyLimit");
  if (!limit) throw new UserError("Aylık limit zorunlu");
  const validUntil = optStr(fd, "validUntil");
  const staffId = optStr(fd, "staffId");
  const data = { discountBps: Math.round(pct * 100), monthlyLimitKurus: limit, validUntil: validUntil ? new Date(validUntil) : null, active: bool(fd, "active"), staffId };
  const b = await db.staffBenefit.upsert({ where: { customerId: c.id }, create: { customerId: c.id, ...data }, update: data });
  await audit({ staffId: staff.id, action: "staff_benefit.save", entity: "StaffBenefit", entityId: b.id, after: { email, ...data } });
  return "Personel avantajı kaydedildi";
});
