"use server";
import { fromTrInput } from "@/lib/tr-time";
import { db } from "@/lib/db";
import { adminAction, bool, int, kurus, optStr, str } from "@/lib/admin-action";
import { slugify, uniqueSlug } from "@/lib/slug";
import { audit } from "@/lib/audit";
import { addRedirect } from "@/lib/services/redirects";
import { saveUpload } from "@/lib/storage";
import { UserError } from "@/lib/errors";
import type { Prisma, PublishStatus } from "@prisma/client";
import { parseStockLines } from "@/lib/services/product-admin";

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
    name, slug: wantedSlug, status, publishAt: publishAt ? new Date(fromTrInput(publishAt)!) : null,
    categoryId: optStr(fd, "categoryId"), shortDesc: optStr(fd, "shortDesc"), description: optStr(fd, "description"),
    careInfo: optStr(fd, "careInfo"), deliveryInfo: optStr(fd, "deliveryInfo"), taxRateBps: int(fd, "taxRateBps", 2000),
    seoTitle: optStr(fd, "seoTitle"), seoDesc: optStr(fd, "seoDesc"), noindex: bool(fd, "noindex"), featured: bool(fd, "featured"), returnable: !bool(fd, "personalized"),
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

/** Toplu işlem: yayınla, taslağa al, arşivle, geri al, öne çıkar/kaldır, kategori ata. */
export const bulkProducts = adminAction("catalog", async (fd, { staff }) => {
  const ids = [...new Set(fd.getAll("ids").map(String))].slice(0, 200);
  const op = str(fd, "op");
  if (!ids.length) throw new UserError("Ürün seçin");
  if (op === "delete") return deleteArchived(ids, fd.get("silOnay") === "on", staff.id);
  const products = await db.product.findMany({ where: { id: { in: ids } }, include: { images: { take: 1 }, variants: { where: { active: true }, take: 1 } } });
  let done = 0; const skipped: string[] = [];
  for (const p of products) {
    let data: Prisma.ProductUpdateInput | null = null;
    if (op === "publish") {
      if (!p.images.length || !p.variants.length) { skipped.push(p.name); continue; }
      data = { status: "PUBLISHED", archivedAt: null, publishAt: null };
    } else if (op === "draft") data = { status: "DRAFT", archivedAt: null };
    else if (op === "archive") data = { status: "ARCHIVED", archivedAt: p.archivedAt ?? new Date() };
    else if (op === "feature") data = { featured: true };
    else if (op === "unfeature") data = { featured: false };
    else if (op === "category") {
      const c = optStr(fd, "categoryId");
      if (c && !(await db.category.findUnique({ where: { id: c } }))) throw new UserError("Kategori bulunamadı");
      data = { category: c ? { connect: { id: c } } : { disconnect: true } };
    } else throw new UserError("İşlem seçin");
    await db.product.update({ where: { id: p.id }, data });
    done++;
  }
  await audit({ staffId: staff.id, action: `product.bulk_${op}`, entity: "Product", after: { ids, done, skipped } });
  return `${done} ürün güncellendi${skipped.length ? ` · görseli veya aktif varyantı olmadığı için yayınlanamayan: ${skipped.slice(0, 5).join(", ")}${skipped.length > 5 ? "…" : ""}` : ""}`;
});

/** Listeden hızlı stok girişi (tek varyantlı ürünler veya seçilen varyant). */
export const quickStock = adminAction("catalog", async (fd, { staff }) => {
  const variantId = str(fd, "variantId");
  const delta = int(fd, "delta");
  if (!delta) throw new UserError("Stok değişimi girin (ör. +10 veya -2)");
  const reason = str(fd, "reason") || (delta > 0 ? "Hızlı stok girişi" : "Hızlı stok düşümü");
  const sku = await applyStock(variantId, delta, reason, staff.id);
  await audit({ staffId: staff.id, action: "stock.adjust", entity: "ProductVariant", entityId: variantId, after: { delta }, reason });
  return `${sku}: stok ${delta > 0 ? "+" : ""}${delta}`;
});

async function applyStock(variantId: string, delta: number, reason: string, staffId: string) {
  return db.$transaction(async (tx) => {
    const [v] = await tx.$queryRaw<{ stock: number; reserved: number; sku: string }[]>`SELECT "stock","reserved","sku" FROM "ProductVariant" WHERE "id"=${variantId} FOR UPDATE`;
    if (!v) throw new UserError("Varyant bulunamadı");
    if (v.stock + delta < v.reserved) throw new UserError(`${v.sku}: stok, rezerve edilen miktarın (${v.reserved}) altına düşürülemez`);
    await tx.productVariant.update({ where: { id: variantId }, data: { stock: { increment: delta } } });
    await tx.stockMovement.create({ data: { variantId, type: "ADJUSTMENT", quantity: delta, reason, staffId } });
    return v.sku;
  });
}

/** Toplu stok girişi / sayım: her satır "SKU adet". Mod "ekle" (giriş/çıkış) veya "say" (sayım sonucu = yeni stok). */
export const bulkStock = adminAction("catalog", async (fd, { staff }) => {
  const mode = str(fd, "mode") === "say" ? "say" : "ekle";
  const reason = str(fd, "reason") || (mode === "say" ? "Stok sayımı" : "Toplu stok girişi");
  const { rows, errors } = parseStockLines(str(fd, "lines"));
  if (!rows.length) throw new UserError(errors[0] ?? "En az bir satır girin: SKU adet");
  if (rows.length > 500) throw new UserError("Tek seferde en fazla 500 satır");
  const variants = await db.productVariant.findMany({ where: { sku: { in: rows.map((r) => r.sku) } } });
  const missing = rows.filter((r) => !variants.some((v) => v.sku === r.sku)).map((r) => r.sku);
  if (missing.length) throw new UserError(`Bulunamayan SKU: ${missing.slice(0, 8).join(", ")}${missing.length > 8 ? "…" : ""}`);
  if (errors.length) throw new UserError(errors.slice(0, 3).join(" · "));
  let changed = 0;
  await db.$transaction(async (tx) => {
    for (const r of rows) {
      const [v] = await tx.$queryRaw<{ id: string; stock: number; reserved: number }[]>`SELECT "id","stock","reserved" FROM "ProductVariant" WHERE "sku"=${r.sku} FOR UPDATE`;
      const delta = mode === "say" ? r.qty - v!.stock : r.qty;
      if (mode === "say" && r.qty < 0) throw new UserError(`${r.sku}: sayım sonucu negatif olamaz`);
      if (!delta) continue;
      if (v!.stock + delta < v!.reserved) throw new UserError(`${r.sku}: stok, rezerve edilen miktarın (${v!.reserved}) altına düşürülemez`);
      await tx.productVariant.update({ where: { id: v!.id }, data: { stock: { increment: delta } } });
      await tx.stockMovement.create({ data: { variantId: v!.id, type: "ADJUSTMENT", quantity: delta, reason: mode === "say" ? `${reason} (sayım: ${r.qty})` : reason, staffId: staff.id } });
      changed++;
    }
  }, { timeout: 30000 });
  await audit({ staffId: staff.id, action: "stock.bulk", entity: "ProductVariant", after: { mode, lines: rows.length, changed }, reason });
  return `${rows.length} satır işlendi · ${changed} varyantın stoğu değişti`;
});

/** Ürünü kopyala: taslak olarak, yeni URL ve "-K" ekli SKU'larla, stok sıfır. Görseller paylaşılır. */
export const duplicateProduct = adminAction("catalog", async (fd, { staff }) => {
  const src = await db.product.findUniqueOrThrow({ where: { id: str(fd, "id") }, include: { images: true, variants: true } });
  const slug = await uniqueSlug(`${src.slug}-kopya`, async (s) => !!(await db.product.findUnique({ where: { slug: s } })));
  const skuFor = async (sku: string) => { let n = 1, s = `${sku}-K`; while (await db.productVariant.findUnique({ where: { sku: s } })) s = `${sku}-K${++n}`; return s; };
  const variants = [];
  for (const v of src.variants) variants.push({ sku: await skuFor(v.sku), name: v.name, barcode: null, options: v.options ?? undefined, priceKurus: v.priceKurus, salePriceKurus: v.salePriceKurus, costKurus: v.costKurus, lowStockAt: v.lowStockAt, weightGr: v.weightGr, active: v.active, sortOrder: v.sortOrder, stock: 0 });
  const p = await db.product.create({ data: {
    name: `${src.name} (kopya)`, slug, shortDesc: src.shortDesc, description: src.description, careInfo: src.careInfo, deliveryInfo: src.deliveryInfo,
    categoryId: src.categoryId, status: "DRAFT", taxRateBps: src.taxRateBps, seoTitle: null, seoDesc: src.seoDesc,
    images: { create: src.images.map((i) => ({ mediaId: i.mediaId, alt: i.alt, sortOrder: i.sortOrder })) },
    variants: { create: variants },
  } });
  await audit({ staffId: staff.id, action: "product.duplicate", entity: "Product", entityId: p.id, after: { from: src.id } });
  return { message: "Ürün kopyalandı (taslak, stok 0). Adı, URL'yi ve SKU'ları kontrol edin.", to: `/admin/urunler/${p.id}` };
});

/** Arşivdeki, hiç siparişte geçmemiş ürünleri kalıcı siler (varyant, görsel, stok hareketi cascade). */
async function deleteArchived(ids: string[], confirmed: boolean, staffId: string) {
  if (!confirmed) throw new UserError("Kalıcı silmek için \"Kalıcı silmeyi onaylıyorum\" kutusunu işaretleyin");
  const products = await db.product.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, slug: true, archivedAt: true, status: true } });
  const ordered = new Set((await db.orderItem.findMany({ where: { productId: { in: ids } }, select: { productId: true }, distinct: ["productId"] })).map((o) => o.productId));
  const deleted: string[] = []; const notArchived: string[] = []; const hasOrders: string[] = [];
  for (const p of products) {
    if (!p.archivedAt && p.status !== "ARCHIVED") { notArchived.push(p.name); continue; }
    if (ordered.has(p.id)) { hasOrders.push(p.name); continue; }
    await db.product.delete({ where: { id: p.id } });
    deleted.push(p.name);
  }
  await audit({ staffId, action: "product.delete", entity: "Product", after: { deleted, notArchived, hasOrders } });
  const parts = [`${deleted.length} ürün kalıcı olarak silindi`];
  if (hasOrders.length) parts.push(`siparişte geçtiği için silinmeyen: ${hasOrders.slice(0, 5).join(", ")}`);
  if (notArchived.length) parts.push(`arşivde olmadığı için silinmeyen: ${notArchived.slice(0, 5).join(", ")}`);
  return parts.join(" · ");
}
