import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { getCustomer } from "@/lib/session";
import { displayPrice, publishedWhere, available } from "@/lib/services/catalog";

/** Favoriler: üyede DB'de, ziyaretçide yalnızca ürün kimlikleri çerezde (otorite verisi değil). */
async function guestIds(): Promise<string[]> {
  const raw = (await cookies()).get("lv_fav")?.value;
  try { return raw ? (JSON.parse(raw) as string[]).filter((x) => typeof x === "string").slice(0, 50) : []; } catch { return []; }
}

export const GET = route(async (req) => {
  const c = await getCustomer();
  const ids = c ? (await db.favorite.findMany({ where: { customerId: c.id }, select: { productId: true } })).map((f) => f.productId) : await guestIds();
  if (!req.nextUrl.searchParams.get("detay")) return ok({ ids });
  const products = await db.product.findMany({ where: { id: { in: ids }, ...publishedWhere() }, include: { images: { take: 1, orderBy: { sortOrder: "asc" }, include: { media: true } }, variants: { where: { active: true }, orderBy: { sortOrder: "asc" } } } });
  return ok({ ids, items: products.map((p) => ({ id: p.id, slug: p.slug, name: p.name, image: p.images[0]?.media.url ?? null, priceKurus: displayPrice(p).current, variantId: p.variants.find((v) => available(v) > 0)?.id ?? null })) });
});

export const POST = route(async (req) => {
  const { productId } = await parseJson(req, z.object({ productId: z.string().min(1).max(40) }));
  const c = await getCustomer();
  let ids: string[];
  let added: boolean;
  if (c) {
    const ex = await db.favorite.findUnique({ where: { customerId_productId: { customerId: c.id, productId } } });
    if (ex) await db.favorite.delete({ where: { customerId_productId: { customerId: c.id, productId } } });
    else await db.favorite.create({ data: { customerId: c.id, productId } });
    added = !ex;
    ids = (await db.favorite.findMany({ where: { customerId: c.id }, select: { productId: true } })).map((f) => f.productId);
  } else {
    const cur = await guestIds();
    added = !cur.includes(productId);
    ids = added ? [...cur, productId] : cur.filter((x) => x !== productId);
    (await cookies()).set("lv_fav", JSON.stringify(ids), { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 180 });
  }
  return ok({ ids, message: added ? "Favorilere eklendi" : "Favorilerden kaldırıldı" });
});
