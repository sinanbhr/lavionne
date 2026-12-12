import { route, ok } from "@/lib/http";
import { cartView } from "@/lib/services/cart";
import { suggestForProducts } from "@/lib/services/cross-sell";

export const GET = route(async () => {
  const v = await cartView();
  return ok({ items: await suggestForProducts(v.items.map((i) => i.productId), 4) });
});
