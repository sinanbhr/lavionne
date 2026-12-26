import type { CardProduct } from "@/components/store/ProductCard";
import { available, displayPrice, type ProductCardData } from "./catalog";

export function toCard(p: ProductCardData): CardProduct {
  const price = displayPrice(p);
  const v = p.variants.find((x) => available(x) > 0) ?? p.variants[0];
  return {
    id: p.id, slug: p.slug, name: p.name, category: p.category?.name ?? null,
    image: p.images[0]?.media.url ?? null, imageAlt: p.images[0]?.alt ?? p.name,
    priceKurus: price.current, originalKurus: price.original, variantId: v?.id ?? null, sku: v?.sku ?? null, variantName: v?.name ?? null,
    inStock: p.variants.some((x) => available(x) > 0), rating: p.rating,
  };
}
