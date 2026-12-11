"use server";
import { db } from "@/lib/db";
import { adminAction, bool, int, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";

export const saveHome = adminAction("catalog", async (fd, { staff }) => {
  const featuredTitle = str(fd, "featuredTitle");
  if (!featuredTitle) throw new UserError("Bölüm başlığı boş olamaz");
  const bestDays = int(fd, "bestDays", 30);
  if (![7, 30, 90, 365].includes(bestDays)) throw new UserError("Geçersiz dönem");
  const data = { featuredTitle, showBest: bool(fd, "showBest"), bestDays };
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
