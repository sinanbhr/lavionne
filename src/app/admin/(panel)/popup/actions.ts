"use server";
import { adminAction, bool, int, optStr, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { getSetting, setSetting } from "@/lib/settings";
import { saveUpload } from "@/lib/storage";
import { UserError } from "@/lib/errors";

export const saveWelcome = adminAction("content", async (fd, { staff }) => {
  const href = str(fd, "href");
  if (!href.startsWith("/") || href.startsWith("//")) throw new UserError("Bağlantı site içi bir yol olmalı (ör. /urunler)");
  const file = fd.get("image");
  const image = file instanceof File && file.size > 0 ? (await saveUpload(file, { alt: "Hoş geldiniz" })).url : undefined;
  const startsAt = optStr(fd, "startsAt"); const endsAt = optStr(fd, "endsAt");
  const data = {
    active: bool(fd, "active"), eyebrow: str(fd, "eyebrow"), title: str(fd, "title"), text: str(fd, "text"), cta: str(fd, "cta"), href,
    delaySec: Math.min(60, Math.max(0, int(fd, "delaySec", 2))), frequencyDays: Math.max(0, int(fd, "frequencyDays", 7)),
    startsAt: startsAt ? new Date(startsAt).toISOString() : null, endsAt: endsAt ? new Date(endsAt).toISOString() : null, ...(image ? { image } : {}),
  };
  if (!data.title) throw new UserError("Başlık zorunlu");
  await setSetting("welcome", data);
  await audit({ staffId: staff.id, action: "popup.update", entity: "Setting", entityId: "welcome", after: data });
  return "Pop-up ayarları kaydedildi";
});

export const bumpCookieVersion = adminAction("content", async (fd, { staff }) => {
  const reason = str(fd, "reason");
  if (!reason) throw new UserError("Sürüm değişikliği gerekçesi zorunlu");
  const cur = await getSetting("cookie");
  const d = new Date();
  const version = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}-v${Number(cur.version.split("-v")[1] ?? 0) + 1}`;
  await setSetting("cookie", { version, reconsentDays: Math.max(30, int(fd, "reconsentDays", cur.reconsentDays)) });
  await audit({ staffId: staff.id, action: "cookie.version", entity: "Setting", entityId: "cookie", before: { version: cur.version }, after: { version }, reason });
  return `Çerez politikası sürümü ${version} oldu; tüm ziyaretçilerden yeniden onay istenecek`;
});
