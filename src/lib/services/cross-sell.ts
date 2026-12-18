import { db } from "../db";
import { available, publishedWhere } from "./catalog";

export type Suggestion = { productId: string; variantId: string; slug: string; name: string; image: string | null; imageAlt: string; priceKurus: number; compareKurus: number | null; reason: string };

/**
 * Sepete öneri: önce "bunu alanlar bunları da aldı" (ödenmiş siparişlerde birlikte geçen ürünler),
 * eksik kalırsa öne çıkan ve aynı kategorideki ürünler. Sepettekiler ve stokta olmayanlar hariç.
 */
export async function suggestForProducts(productIds: string[], limit = 4): Promise<Suggestion[]> {
  const exclude = new Set(productIds);
  const scores = new Map<string, number>();
  if (productIds.length) {
    const rows = await db.$queryRaw<{ productId: string; n: bigint }[]>`
      SELECT b."productId", COUNT(DISTINCT b."orderId")::bigint AS n
      FROM "OrderItem" a
      JOIN "OrderItem" b ON b."orderId" = a."orderId" AND b."productId" <> a."productId"
      JOIN "Order" o ON o.id = a."orderId"
      WHERE a."productId" = ANY(${productIds}) AND o."paidAt" IS NOT NULL AND o."status" NOT IN ('CANCELLED','REFUNDED')
      GROUP BY b."productId" ORDER BY n DESC LIMIT 20`;
    for (const r of rows) if (!exclude.has(r.productId)) scores.set(r.productId, Number(r.n));
  }
  const cats = productIds.length ? (await db.product.findMany({ where: { id: { in: productIds } }, select: { categoryId: true } })).map((p) => p.categoryId).filter((c): c is string => !!c) : [];
  const candidates = await db.product.findMany({
    where: { ...publishedWhere(), id: { notIn: [...exclude] }, OR: [{ id: { in: [...scores.keys()] } }, { featured: true }, ...(cats.length ? [{ categoryId: { in: cats } }] : [])] },
    include: { variants: { where: { active: true }, orderBy: { sortOrder: "asc" } }, images: { orderBy: { sortOrder: "asc" }, take: 1, include: { media: true } } },
    take: 40,
  });
  const out: (Suggestion & { score: number })[] = [];
  for (const p of candidates) {
    const v = p.variants.find((x) => available(x) > 0);
    if (!v) continue;
    const bought = scores.get(p.id) ?? 0;
    const score = bought * 100 + (p.featured ? 10 - Math.min(p.featuredOrder, 9) : 0) + (p.categoryId && cats.includes(p.categoryId) ? 5 : 0);
    out.push({
      productId: p.id, variantId: v.id, slug: p.slug, name: p.name, image: p.images[0]?.media.url ?? null, imageAlt: p.images[0]?.alt ?? p.name,
      priceKurus: v.salePriceKurus ?? v.priceKurus, compareKurus: v.salePriceKurus ? v.priceKurus : null,
      reason: bought ? "Bunu alanlar bunu da aldı" : p.featured ? "Öne çıkan" : "Size uygun", score,
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit).map(({ score: _s, ...r }) => { void _s; return r; });
}
