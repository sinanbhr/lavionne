"use server";
import { db } from "@/lib/db";
import { adminAction, kurus, optStr, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { CHANNELS } from "@/lib/attribution";

export const addAdSpend = adminAction("marketing", async (fd, { staff }) => {
  const day = str(fd, "day"), channel = str(fd, "channel");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new UserError("Tarih seçin");
  if (!(CHANNELS as readonly string[]).includes(channel)) throw new UserError("Kanal seçin");
  const amount = kurus(fd, "amount");
  if (amount == null || amount <= 0) throw new UserError("Harcama tutarı girin");
  if (amount > 100_000_000_00) throw new UserError("Tutar çok yüksek");
  const s = await db.adSpend.create({ data: { day: new Date(`${day}T00:00:00Z`), channel, campaign: optStr(fd, "campaign")?.slice(0, 120), amountKurus: amount, note: optStr(fd, "note")?.slice(0, 300), staffId: staff.id } });
  await audit({ staffId: staff.id, action: "adspend.create", entity: "AdSpend", entityId: s.id, after: { day, channel, amount } });
  return "Reklam harcaması kaydedildi";
});

export const deleteAdSpend = adminAction("marketing", async (fd, { staff }) => {
  const id = str(fd, "id");
  const before = await db.adSpend.findUnique({ where: { id } });
  if (!before) throw new UserError("Kayıt bulunamadı");
  await db.adSpend.delete({ where: { id } });
  await audit({ staffId: staff.id, action: "adspend.delete", entity: "AdSpend", entityId: id, before: { day: before.day, channel: before.channel, amount: before.amountKurus } });
  return "Harcama kaydı silindi";
});
