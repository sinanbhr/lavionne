import type { Prisma } from "@prisma/client";
import { db } from "../db";

/** Yayındaki ürün koşulu (zamanlanmış ürünler yayın tarihinde otomatik görünür). */
export function publishedWhere(now = new Date()): Prisma.ProductWhereInput {
  return {
    archivedAt: null,
    OR: [{ status: "PUBLISHED" }, { status: "SCHEDULED", publishAt: { lte: now } }],
  };
}

export const productCardInclude = {
  category: { select: { name: true, slug: true } },
  images: { orderBy: { sortOrder: "asc" }, take: 1, include: { media: true } },
  variants: { where: { active: true }, orderBy: { sortOrder: "asc" } },
} satisfies Prisma.ProductInclude;

export type ProductCardData = Prisma.ProductGetPayload<{ include: typeof productCardInclude }> & {
  rating: { avg: number; count: number } | null;
};

export async function withRatings<T extends { id: string }>(products: T[]): Promise<(T & { rating: { avg: number; count: number } | null })[]> {
  if (!products.length) return [];
  const agg = await db.review.groupBy({
    by: ["productId"], where: { productId: { in: products.map((p) => p.id) }, status: "PUBLISHED" },
    _avg: { rating: true }, _count: { _all: true },
  });
  const map = new Map(agg.map((a) => [a.productId, { avg: a._avg.rating ?? 0, count: a._count._all }]));
  return products.map((p) => ({ ...p, rating: map.get(p.id) ?? null }));
}

export async function featuredProducts(): Promise<ProductCardData[]> {
  const list = await db.product.findMany({ where: { ...publishedWhere(), featured: true }, orderBy: { featuredOrder: "asc" }, include: productCardInclude });
  return withRatings(list);
}

export type ListOptions = { categorySlug?: string; q?: string; sort?: string; page?: number; perPage?: number };

export async function listProducts(opts: ListOptions) {
  const perPage = opts.perPage ?? 12;
  const page = Math.max(1, opts.page ?? 1);
  const where: Prisma.ProductWhereInput = {
    ...publishedWhere(),
    ...(opts.categorySlug ? { category: { slug: opts.categorySlug, active: true } } : {}),
    ...(opts.q ? { OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { shortDesc: { contains: opts.q, mode: "insensitive" } }, { variants: { some: { sku: { contains: opts.q, mode: "insensitive" } } } }] } : {}),
  };
  const orderBy: Prisma.ProductOrderByWithRelationInput[] =
    opts.sort === "yeni" ? [{ createdAt: "desc" }] : opts.sort === "ad" ? [{ name: "asc" }] : [{ featured: "desc" }, { featuredOrder: "asc" }, { createdAt: "desc" }];
  const [total, items] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({ where, orderBy, include: productCardInclude, skip: (page - 1) * perPage, take: perPage }),
  ]);
  let rated = await withRatings(items);
  if (opts.sort === "fiyat-artan" || opts.sort === "fiyat-azalan") {
    const dir = opts.sort === "fiyat-artan" ? 1 : -1;
    rated = rated.sort((a, b) => dir * (displayPrice(a).current - displayPrice(b).current));
  }
  return { items: rated, total, page, pages: Math.max(1, Math.ceil(total / perPage)) };
}

/**
 * En çok satanlar: seçilen dönemde TESLİM EDİLMİŞ siparişlerdeki satılan adet eksi iade edilen adet.
 */
export async function bestSellers(days: number, limit = 4) {
  const since = new Date(Date.now() - days * 864e5);
  const rows = await db.$queryRaw<{ productId: string; sold: bigint }[]>`
    SELECT oi."productId", SUM(oi."quantity" - oi."refundedQty")::bigint AS sold
    FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId"
    WHERE o."deliveredAt" IS NOT NULL AND o."deliveredAt" >= ${since}
      AND o."status" IN ('DELIVERED','PARTIALLY_REFUNDED')
    GROUP BY oi."productId" HAVING SUM(oi."quantity" - oi."refundedQty") > 0
    ORDER BY sold DESC LIMIT ${limit}`;
  if (!rows.length) return [];
  const products = await db.product.findMany({ where: { ...publishedWhere(), id: { in: rows.map((r) => r.productId) } }, include: productCardInclude });
  const order = new Map(rows.map((r, i) => [r.productId, i]));
  const withR = await withRatings(products);
  return withR.sort((a, b) => order.get(a.id)! - order.get(b.id)!).map((p) => ({ ...p, sold: Number(rows.find((r) => r.productId === p.id)!.sold) }));
}

export function displayPrice(p: { variants: { priceKurus: number; salePriceKurus: number | null }[] }) {
  const v = p.variants[0];
  if (!v) return { current: 0, original: null as number | null };
  return v.salePriceKurus != null && v.salePriceKurus < v.priceKurus
    ? { current: v.salePriceKurus, original: v.priceKurus }
    : { current: v.priceKurus, original: null };
}

export function available(v: { stock: number; reserved: number }) {
  return Math.max(0, v.stock - v.reserved);
}
