"use server";
import { fromTrInput } from "@/lib/tr-time";
import { db } from "@/lib/db";
import { adminAction, bool, int, kurus, optStr, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";

export const saveCoupon = adminAction("marketing", async (fd, { staff }) => {
  const id = optStr(fd, "id");
  const code = str(fd, "code").toUpperCase().replace(/[^A-Z0-9_-]/g, "");
  if (code.length < 3) throw new UserError("Kupon kodu en az 3 karakter (A-Z, 0-9) olmalı");
  const kind = str(fd, "kind");
  if (!["PERCENT", "AMOUNT", "FREE_SHIPPING"].includes(kind)) throw new UserError("Geçersiz kupon türü");
  let value = 0;
  if (kind === "PERCENT") { const p = Number(str(fd, "value").replace(",", ".")); if (!(p > 0 && p <= 90)) throw new UserError("Yüzde 1–90 arasında olmalı"); value = Math.round(p * 100); }
  if (kind === "AMOUNT") { value = kurus(fd, "value") ?? 0; if (value <= 0) throw new UserError("İndirim tutarı girin"); }
  const startsAt = optStr(fd, "startsAt"); const endsAt = optStr(fd, "endsAt");
  if (startsAt && endsAt && new Date(fromTrInput(endsAt)!) <= new Date(fromTrInput(startsAt)!)) throw new UserError("Bitiş tarihi başlangıçtan sonra olmalı");
  const clash = await db.coupon.findUnique({ where: { code } });
  if (clash && clash.id !== id) throw new UserError("Bu kod zaten var");
  const list = (k: string) => str(fd, k).split(/[\s,]+/).filter(Boolean);
  const data = {
    code, kind, value, minCartKurus: kurus(fd, "minCart") ?? 0, maxDiscountKurus: kurus(fd, "maxDiscount"),
    startsAt: startsAt ? new Date(fromTrInput(startsAt)!) : null, endsAt: endsAt ? new Date(fromTrInput(endsAt)!) : null,
    usageLimit: str(fd, "usageLimit") ? int(fd, "usageLimit") : null, perCustomer: str(fd, "perCustomer") ? int(fd, "perCustomer") : null,
    productIds: list("productIds"), categoryIds: list("categoryIds"), segments: list("segments"),
    stackable: bool(fd, "stackable"), active: bool(fd, "active"),
  };
  const c = id ? await db.coupon.update({ where: { id }, data }) : await db.coupon.create({ data });
  await audit({ staffId: staff.id, action: id ? "coupon.update" : "coupon.create", entity: "Coupon", entityId: c.id, after: data });
  return { message: "Kupon kaydedildi", to: "/admin/kuponlar" };
});
