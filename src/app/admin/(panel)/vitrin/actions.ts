"use server";
import { db } from "@/lib/db";
import { adminAction, bool, int, optStr, str } from "@/lib/admin-action";
import { getSetting, setSetting } from "@/lib/settings";
import { saveUpload } from "@/lib/storage";
import { fromTrInput } from "@/lib/tr-time";
import { PROMO_KEYS, PROMO_LABEL, safeHref, type Promo, type PromoKey, type ShopPromos } from "@/lib/promos";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";

export const saveHome = adminAction("catalog", async (fd, { staff }) => {
  const featuredTitle = str(fd, "featuredTitle");
  if (!featuredTitle) throw new UserError("Bölüm başlığı boş olamaz");
  const bestDays = int(fd, "bestDays", 30);
  if (![7, 30, 90, 365].includes(bestDays)) throw new UserError("Geçersiz dönem");
  const heroEyebrow = (optStr(fd, "heroEyebrow") ?? "").slice(0, 60);
  const heroTag = (optStr(fd, "heroTag") ?? "").slice(0, 60);
  const prev = await db.homeSettings.findUnique({ where: { id: 1 } });
  const blocks = { ...((prev?.blocks as Record<string, unknown> | null) ?? {}), heroEyebrow, heroTag, heroTagShow: bool(fd, "heroTagShow") };
  const data = { featuredTitle, showBest: bool(fd, "showBest"), bestDays, blocks };
  await db.homeSettings.upsert({ where: { id: 1 }, create: data, update: data });
  await audit({ staffId: staff.id, action: "home.update", entity: "HomeSettings", entityId: "1", after: data });
  return "Vitrin ayarları kaydedildi";
});

export const saveFeatured = adminAction("catalog", async (fd, { staff }) => {
  const ids = fd.getAll("productId").map(String);
  await db.$transaction(async (tx) => {
    for (const id of ids) {
      await tx.product.update({ where: { id }, data: { featured: fd.get(`f_${id}`) === "on", featuredOrder: int(fd, `o_${id}`) } });
    }
  });
  await audit({ staffId: staff.id, action: "home.featured", entity: "Product", after: { count: ids.length } });
  return "Öne çıkan ürünler ve sıralama kaydedildi";
});

export const savePromo = adminAction("catalog", async (fd, { staff }) => {
  const key = str(fd, "key") as PromoKey;
  if (!PROMO_KEYS.includes(key)) throw new UserError("Alan bulunamadı");
  const all = await getSetting("shopPromos");
  const cur = all[key];
  const up = async (name: string) => { const f = fd.get(name); return f instanceof File && f.size > 0 ? (await saveUpload(f, { alt: str(fd, "title") || "Kampanya" })).url : null; };
  const href = safeHref(str(fd, "href") || "/urunler");
  if (!href) throw new UserError("Bağlantı site içi bir yol (/urunler gibi) ya da https:// ile başlayan bir adres olmalı");
  const t = (k: string, max: number) => str(fd, k).slice(0, max);
  const startsAt = fromTrInput(optStr(fd, "startsAt")), endsAt = fromTrInput(optStr(fd, "endsAt"));
  if (startsAt === "invalid" || endsAt === "invalid") throw new UserError("Tarih geçersiz");
  if (startsAt && endsAt && endsAt <= startsAt) throw new UserError("Bitiş tarihi başlangıçtan sonra olmalı");
  const where = fd.getAll("where").map(String).filter((w) => /^[a-z0-9*-]{1,80}$/.test(w));
  const next: Promo = {
    ...cur, active: bool(fd, "active"), startsAt, endsAt,
    tag: t("tag", 40), title: t("title", 80), titleEm: t("titleEm", 80), text: t("text", 240), button: t("button", 30), href,
    image: (await up("image")) ?? cur.image, imageMobile: bool(fd, "clearMobile") ? "" : (await up("imageMobile")) ?? cur.imageMobile,
    where,
    ...(key === "hero" ? { countdown: bool(fd, "countdown") } : {}),
    ...(key === "card" ? { position: Math.min(24, Math.max(1, int(fd, "position", 4))) } : {}),
  };
  if (next.active) {
    if (!next.title) throw new UserError("Yayına almak için başlık yazın");
    if (!next.image) throw new UserError("Yayına almak için görsel yükleyin");
    if (!next.where.length) throw new UserError("Alanın görüneceği en az bir sayfa seçin");
  }
  await setSetting("shopPromos", { [key]: next } as Partial<ShopPromos>);
  await audit({ staffId: staff.id, action: "promo.update", entity: "Setting", entityId: `shopPromos:${key}`, before: cur, after: next });
  return { message: `${PROMO_LABEL[key]} kaydedildi${next.active ? " ve yayında" : " (kapalı)"}`, to: `/admin/vitrin#kampanya-${key}` };
});
