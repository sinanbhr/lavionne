import { route, ok } from "@/lib/http";
import { displayPrice, listProducts } from "@/lib/services/catalog";

export const GET = route(async (req) => {
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  const r = await listProducts({ q: q || undefined, perPage: 8 });
  return ok({ items: r.items.map((p) => ({ id: p.id, slug: p.slug, name: p.name, image: p.images[0]?.media.url ?? null, priceKurus: displayPrice(p).current })) });
});
