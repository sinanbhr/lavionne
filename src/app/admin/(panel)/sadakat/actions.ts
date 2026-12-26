"use server";
import { db } from "@/lib/db";
import { adminAction, bool, int, kurus, optStr, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";

export const saveLoyaltySettings = adminAction("marketing", async (fd, { staff }) => {
  const maxPct = Number(str(fd, "maxRedeem").replace(",", "."));
  if (!(maxPct >= 0 && maxPct <= 100)) throw new UserError("Kullanım üst sınırı 0–100 arası olmalı");
  const data = { enabled: bool(fd, "enabled"), pointValueKurus: Math.max(1, int(fd, "pointValueKurus", 1)), expiryDays: Math.max(0, int(fd, "expiryDays", 365)), maxRedeemBps: Math.round(maxPct * 100) };
  await db.loyaltySettings.upsert({ where: { id: 1 }, create: data, update: data });
  await audit({ staffId: staff.id, action: "loyalty.settings", entity: "LoyaltySettings", entityId: "1", after: data });
  return "Sadakat ayarları kaydedildi";
});

export const saveTier = adminAction("marketing", async (fd, { staff }) => {
  const id = optStr(fd, "id");
  const name = str(fd, "name");
  if (!name) throw new UserError("Seviye adı zorunlu");
  const data = { name, minSpendKurus: kurus(fd, "minSpend") ?? 0, earnRateBps: Math.round(Number(str(fd, "earnRate").replace(",", ".")) * 100) || 0, perks: optStr(fd, "perks"), sortOrder: int(fd, "sortOrder") };
  const t = id ? await db.loyaltyTier.update({ where: { id }, data }) : await db.loyaltyTier.create({ data });
  await audit({ staffId: staff.id, action: "loyalty.tier", entity: "LoyaltyTier", entityId: t.id, after: data });
  return "Seviye kaydedildi";
});

export const adjustPoints = adminAction("marketing", async (fd, { staff }) => {
  const email = str(fd, "email").toLowerCase();
  const points = int(fd, "points");
  const note = str(fd, "note");
  if (!points || !note) throw new UserError("Puan (+/-) ve açıklama zorunlu");
  const c = await db.customer.findUnique({ where: { email }, include: { loyaltyAccount: true } });
  if (!c) throw new UserError("Müşteri bulunamadı");
  await db.$transaction(async (tx) => {
    const acc = c.loyaltyAccount ?? (await tx.loyaltyAccount.create({ data: { customerId: c.id } }));
    const [row] = await tx.$queryRaw<{ balance: number }[]>`SELECT "balance" FROM "LoyaltyAccount" WHERE "id"=${acc.id} FOR UPDATE`;
    if ((row?.balance ?? 0) + points < 0) throw new UserError("Bakiye eksiye düşemez");
    await tx.loyaltyAccount.update({ where: { id: acc.id }, data: { balance: { increment: points } } });
    await tx.loyaltyTransaction.create({ data: { accountId: acc.id, points, kind: "ADJUST", note } });
    await audit({ staffId: staff.id, action: "loyalty.adjust", entity: "Customer", entityId: c.id, after: { points }, reason: note }, tx);
  });
  return "Puan düzeltmesi kaydedildi";
});
