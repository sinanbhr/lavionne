"use server";
import { db } from "@/lib/db";
import { adminAction, bool, int, kurus, optStr, str } from "@/lib/admin-action";
import { slugify, uniqueSlug } from "@/lib/slug";
import { audit } from "@/lib/audit";
import { addRedirect } from "@/lib/services/redirects";
import { saveUpload } from "@/lib/storage";
import { UserError } from "@/lib/errors";
import type { PublishStatus } from "@prisma/client";

const STATUSES: PublishStatus[] = ["DRAFT", "PUBLISHED", "SCHEDULED", "ARCHIVED"];

export const createProduct = adminAction("catalog", async (fd, { staff }) => {
  const name = str(fd, "name");
  if (name.length < 2) throw new UserError("Ürün adı zorunlu");
  const sku = str(fd, "sku").toUpperCase();
  if (!sku) throw new UserError("SKU zorunlu");
  if (await db.productVariant.findUnique({ where: { sku } })) throw new UserError("Bu SKU zaten kullanılıyor");
  const price = kurus(fd, "price");
  if (price == null || price <= 0) throw new UserError("Satış fiyatı zorunlu");
  const slug = await uniqueSlug(str(fd, "slug") || name, async (s) => !!(await db.product.findUnique({ where: { slug: s } })));
  const stock = int(fd, "stock");
  const p = await db.product.create({ data: {
    name, slug, categoryId: optStr(fd, "categoryId"), status: "DRAFT", taxRateBps: int(fd, "taxRateBps", 2000),
    variants: { create: { sku, barcode: optStr(fd, "barcode"), priceKurus: price, costKurus: kurus(fd, "cost"), stock, movements: { create: { type: "INITIAL", quantity: stock, reason: "İlk stok", staffId: staff.id } } } },
  } });
  await audit({ staffId: staff.id, action: "product.create", entity: "Product", entityId: p.id, after: { name, slug, sku } });
  return { message: "Ürün taslak olarak oluşturuldu. Görsel ve açıklama ekleyip yayınlayın.", to: `/admin/urunler/${p.id}` };
});

export const saveProduct = adminAction("catalog", async (fd, { staff }) => {
  const id = str(fd, "id");
  const before = await db.product.findUniqueOrThrow({ where: { id }, include: { images: true, variants: true } });
  const name = str(fd, "name");
  if (name.length < 2) throw new UserError("Ürün adı zorunlu");
  const wantedSlug = slugify(str(fd, "slug") || name);
  if (!wantedSlug) throw new UserError("Geçerli bir URL girin");
  if (wantedSlug !== before.slug && (await db.product.findUnique({ where: { slug: wantedSlug } }))) throw new UserError("Bu URL başka bir üründe kullanılıyor");
  const status = str(fd, "status") as PublishStatus;
  if (!STATUSES.includes(status)) throw new UserError("Geçersiz yayın durumu");
  const publishAt = optStr(fd, "publishAt");
  if (status === "SCHEDULED" && !publishAt) throw new UserError("Zamanlanmış yayın için tarih girin");
  if (status === "PUBLISHED" && !before.images.length) throw new UserError("Yayınlamadan önce en az bir görsel ekleyin");
  if (status === "PUBLISHED" && !before.variants.some((v) => v.active)) throw new UserError("Yayınlamak için aktif bir varyant gerekli");
  const data = {
    name, slug: wantedSlug, status, publishAt: publishAt ? new Date(publishAt) : null,
    categoryId: optStr(fd, "categoryId"), shortDesc: optStr(fd, "shortDesc"), description: optStr(fd, "description"),
    careInfo: optStr(fd, "careInfo"), deliveryInfo: optStr(fd, "deliveryInfo"), taxRateBps: int(fd, "taxRateBps", 2000),
    seoTitle: optStr(fd, "seoTitle"), seoDesc: optStr(fd, "seoDesc"), noindex: bool(fd, "noindex"), featured: bool(fd, "featured"),
    archivedAt: status === "ARCHIVED" ? before.archivedAt ?? new Date() : null,
  };
  await db.$transaction(async (tx) => {
    await tx.product.update({ where: { id }, data });
    if (wantedSlug !== before.slug) await addRedirect(`/urun/${before.slug}`, `/urun/${wantedSlug}`, true, tx);
    await audit({ staffId: staff.id, action: "product.update", entity: "Product", entityId: id, before: { name: before.name, slug: before.slug, status: before.status }, after: { name, slug: wantedSlug, status } }, tx);
  });
  return wantedSlug !== before.slug ? "Kaydedildi. Eski URL için 301 yönlendirme oluşturuldu." : "Ürün kaydedildi";
});

export const saveVariant = adminAction("catalog", async (fd, { staff }) => {
  const id = optStr(fd, "variantId");
  const productId = str(fd, "productId");
  const sku = str(fd, "sku").toUpperCase();
  const price = kurus(fd, "price");
  if (!sku || price == null || price <= 0) throw new UserError("SKU ve fiyat zorunlu");
  const sale = kurus(fd, "salePrice");
  if (sale != null && sale >= price) throw new UserError("İndirimli fiyat satış fiyatından düşük olmalı");
  const dup = await db.productVariant.findUnique({ where: { sku } });
  if (dup && dup.id !== id) throw new UserError("Bu SKU başka bir varyantta kullanılıyor");
  const data = { sku, name: str(fd, "name") || "Standart", barcode: optStr(fd, "barcode"), priceKurus: price, salePriceKurus: sale, costKurus: kurus(fd, "cost"), lowStockAt: int(fd, "lowStockAt", 3), weightGr: int(fd, "weightGr") || null, active: bool(fd, "active"), sortOrder: int(fd, "sortOrder") };
  if (id) {
    const before = await db.productVariant.findUniqueOrThrow({ where: { id } });
    await db.productVariant.update({ where: { id }, data });
    await audit({ staffId: staff.id, action: "variant.update", entity: "ProductVariant", entityId: id, before: { sku: before.sku, price: before.priceKurus, sale: before.salePriceKurus }, after: { sku, price, sale } });
  } else {
    const stock = int(fd, "stock");
    const v = await db.productVariant.create({ data: { ...data, productId, stock, movements: { create: { type: "INITIAL", quantity: stock, reason: "Yeni varyant", staffId: staff.id } } } });
    await audit({ staffId: staff.id, action: "variant.create", entity: "ProductVariant", entityId: v.id, after: data });
  }
  return "Varyant kaydedildi";
});

export const adjustStock = adminAction("catalog", async (fd, { staff }) => {
  const variantId = str(fd, "variantId");
  const delta = int(fd, "delta");
  const reason = str(fd, "reason");
  if (!delta) throw new UserError("Değişim miktarı girin (+/-)");
  if (!reason) throw new UserError("Stok hareketi için açıklama zorunlu");
  await db.$transaction(async (tx) => {
    const [v] = await tx.$queryRaw<{ stock: number; reserved: number }[]>`SELECT "stock","reserved" FROM "ProductVariant" WHERE "id"=${variantId} FOR UPDATE`;
    if (!v) throw new UserError("Varyant bulunamadı");
    if (v.stock + delta < v.reserved) throw new UserError(`Stok rezerve edilen miktarın (${v.reserved}) altına düşürülemez`);
    await tx.productVariant.update({ where: { id: variantId }, data: { stock: { increment: delta } } });
    await tx.stockMovement.create({ data: { variantId, type: "ADJUSTMENT", quantity: delta, reason, staffId: staff.id } });
  });
  await audit({ staffId: staff.id, action: "stock.adjust", entity: "ProductVariant", entityId: variantId, after: { delta }, reason });
  return "Stok güncellendi";
});

export const uploadImage = adminAction("catalog", async (fd, { staff }) => {
  const productId = str(fd, "productId");
  const alt = str(fd, "alt");
  if (!alt) throw new UserError("Görsel alternatif metni (alt) zorunlu");
  const m = await saveUpload(fd.get("file") as File, { alt });
  const count = await db.productImage.count({ where: { productId } });
  await db.productImage.create({ data: { productId, mediaId: m.id, alt, sortOrder: count } });
  await audit({ staffId: staff.id, action: "product.image_add", entity: "Product", entityId: productId, after: { mediaId: m.id } });
  return "Görsel yüklendi";
});

export const updateImage = adminAction("catalog", async (fd, { staff }) => {
  const id = str(fd, "imageId");
  const op = str(fd, "op");
  const img = await db.productImage.findUniqueOrThrow({ where: { id } });
  if (op === "delete") {
    await db.productImage.delete({ where: { id } });
    await audit({ staffId: staff.id, action: "product.image_remove", entity: "Product", entityId: img.productId });
    return "Görsel kaldırıldı";
  }
  if (op === "first") {
    await db.$transaction([
      db.productImage.updateMany({ where: { productId: img.productId }, data: { sortOrder: { increment: 1 } } }),
      db.productImage.update({ where: { id }, data: { sortOrder: 0 } }),
    ]);
    return "Kapak görseli güncellendi";
  }
  const alt = str(fd, "alt");
  if (!alt) throw new UserError("Alt metin boş olamaz");
  await db.productImage.update({ where: { id }, data: { alt } });
  return "Alt metin kaydedildi";
});
