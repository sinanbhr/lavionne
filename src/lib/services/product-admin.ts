import { Prisma } from "@prisma/client";
import { db } from "../db";

/** Yönetim → Ürünler ve stok: sekmeler, stok durumları, satış hızı. */
export const PRODUCT_TABS = [
  { key: "tumu", label: "Tümü" },
  { key: "yayinda", label: "Yayında" },
  { key: "taslak", label: "Taslak / zamanlanmış" },
  { key: "kritik", label: "Kritik stok" },
  { key: "tukendi", label: "Tükendi" },
  { key: "arsiv", label: "Arşiv" },
] as const;
export type ProductTab = (typeof PRODUCT_TABS)[number]["key"];
export const productTabOf = (k?: string) => PRODUCT_TABS.find((t) => t.key === k) ?? PRODUCT_TABS[0];

export const SORTS = {
  guncel: { label: "Son güncellenen", orderBy: { updatedAt: "desc" } },
  ad: { label: "Ada göre (A–Z)", orderBy: { name: "asc" } },
  yeni: { label: "En yeni", orderBy: { createdAt: "desc" } },
} as const satisfies Record<string, { label: string; orderBy: Prisma.ProductOrderByWithRelationInput }>;
export const EXTRA_SORTS = { stok: "Stok (azdan çoğa)", satis: "En çok satan (30 gün)" } as const;

export const MOVEMENT_LABELS: Record<string, string> = {
  INITIAL: "İlk stok", ADJUSTMENT: "Elle düzeltme", SALE: "Satış", RETURN: "İade girişi", CANCEL: "İptal girişi", RESERVATION: "Rezervasyon", RELEASE: "Rezervasyon bırakıldı",
};

/** Stok durumuna göre ürün kimlikleri (yalnızca aktif varyantlar, arşiv hariç). */
async function stockIds() {
  const rows = await db.$queryRaw<{ id: string; out: boolean; low: boolean }[]>`
    SELECT p."id",
      bool_and(v."stock" - v."reserved" <= 0) AS out,
      bool_or(v."stock" - v."reserved" <= v."lowStockAt") AS low
    FROM "Product" p JOIN "ProductVariant" v ON v."productId" = p."id" AND v."active"
    WHERE p."archivedAt" IS NULL AND p."status" <> 'ARCHIVED'
    GROUP BY p."id"`;
  return { out: rows.filter((r) => r.out).map((r) => r.id), low: rows.filter((r) => !r.out && r.low).map((r) => r.id) };
}

export async function productWhere(sp: Record<string, string | undefined>) {
  const tab = productTabOf(sp.sekme).key;
  const q = sp.q?.trim();
  const ids = tab === "kritik" || tab === "tukendi" ? await stockIds() : null;
  const where: Prisma.ProductWhereInput = {
    ...(tab === "arsiv" ? { status: "ARCHIVED" } : { status: { not: "ARCHIVED" } }),
    ...(tab === "yayinda" ? { status: "PUBLISHED" } : tab === "taslak" ? { status: { in: ["DRAFT", "SCHEDULED"] } } : {}),
    ...(tab === "kritik" ? { id: { in: ids!.low } } : tab === "tukendi" ? { id: { in: ids!.out } } : {}),
    ...(sp.kategori ? { categoryId: sp.kategori === "yok" ? null : sp.kategori } : {}),
    ...(q ? { OR: [
      { name: { contains: q, mode: "insensitive" } },
      { variants: { some: { sku: { contains: q, mode: "insensitive" } } } },
      { variants: { some: { barcode: { contains: q } } } },
      { category: { name: { contains: q, mode: "insensitive" } } },
    ] } : {}),
  };
  return where;
}

export async function productCounts() {
  const [byStatus, ids, value] = await Promise.all([
    db.product.groupBy({ by: ["status"], _count: { _all: true } }),
    stockIds(),
    db.$queryRaw<{ cost: bigint | null; retail: bigint | null; missing: bigint }[]>`
      SELECT SUM(v."stock" * COALESCE(v."costKurus", 0))::bigint AS cost, SUM(v."stock" * COALESCE(v."salePriceKurus", v."priceKurus"))::bigint AS retail,
             COUNT(*) FILTER (WHERE v."costKurus" IS NULL AND v."stock" > 0)::bigint AS missing
      FROM "ProductVariant" v JOIN "Product" p ON p."id" = v."productId" WHERE p."status" <> 'ARCHIVED' AND v."active" AND p."isDemo" = false`,
  ]);
  const n = (s: string) => byStatus.find((r) => r.status === s)?._count._all ?? 0;
  return {
    tumu: n("PUBLISHED") + n("DRAFT") + n("SCHEDULED"), yayinda: n("PUBLISHED"), taslak: n("DRAFT") + n("SCHEDULED"), arsiv: n("ARCHIVED"),
    kritik: ids.low.length, tukendi: ids.out.length,
    stockCost: Number(value[0]?.cost ?? 0), stockRetail: Number(value[0]?.retail ?? 0), missingCost: Number(value[0]?.missing ?? 0),
  } satisfies Record<ProductTab, number> & Record<string, number>;
}

/** Son N günde ödenmiş siparişlerde satılan adet (demo hariç; production'da test siparişleri de hariç). */
export async function soldByProduct(productIds: string[], days = 30) {
  if (!productIds.length) return new Map<string, number>();
  const since = new Date(Date.now() - days * 864e5);
  const prod = process.env.APP_ENV === "production";
  const rows = await db.$queryRaw<{ productId: string; qty: bigint }[]>`
    SELECT oi."productId", SUM(oi."quantity" - oi."refundedQty")::bigint AS qty
    FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId"
    WHERE oi."productId" IN (${Prisma.join(productIds)}) AND o."paidAt" >= ${since} AND o."isDemo" = false AND (${!prod} OR o."isTest" = false)
      AND o."status" IN ('PAID','PREPARING','SHIPPED','DELIVERED','PARTIALLY_REFUNDED')
    GROUP BY oi."productId"`;
  return new Map(rows.map((r) => [r.productId, Number(r.qty)]));
}

/** Kâr marjı (KDV hariç satış fiyatına göre). Maliyet yoksa null. */
export function marginOf(priceKurus: number, costKurus: number | null, taxRateBps: number): number | null {
  if (costKurus == null || priceKurus <= 0) return null;
  const net = (priceKurus * 10000) / (10000 + taxRateBps);
  return (net - costKurus) / net;
}

/** "SKU adet" satırlarını ayrıştırır (ayraç: boşluk, sekme, ; veya ,). Hatalı satırlar ayrı döner. */
export function parseStockLines(text: string): { rows: { sku: string; qty: number }[]; errors: string[] } {
  const rows: { sku: string; qty: number }[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((line, i) => {
    const m = /^([^\s;,\t]+)[\s;,\t]+([+-]?\d+)$/.exec(line);
    if (!m) { errors.push(`${i + 1}. satır anlaşılamadı: "${line.slice(0, 40)}"`); return; }
    rows.push({ sku: m[1]!.toUpperCase(), qty: Number(m[2]) });
  });
  return { rows, errors };
}
