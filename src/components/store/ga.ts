import type { CardProduct } from "./ProductCard";

/**
 * GA4 e-ticaret öğe biçimi. Yalnızca ürün bilgisi taşır; kişisel veri, e-posta, telefon, adres veya kart bilgisi ASLA eklenmez.
 * item_id her olayda aynıdır (varyant SKU) — view_item, add_to_cart, purchase eşleşir.
 */
export type GaItemInput = {
  sku: string | null | undefined; name: string; variant?: string | null; category?: string | null;
  priceKurus: number; quantity?: number; index?: number; listId?: string; listName?: string; coupon?: string | null;
};

export const GA_BRAND = "LA VIONNE";

export function gaItem(i: GaItemInput) {
  return {
    item_id: i.sku ?? undefined,
    item_name: i.name,
    item_brand: GA_BRAND,
    ...(i.category ? { item_category: i.category } : {}),
    ...(i.variant && i.variant !== "Standart" ? { item_variant: i.variant } : {}),
    price: i.priceKurus / 100,
    quantity: i.quantity ?? 1,
    ...(i.index != null ? { index: i.index } : {}),
    ...(i.listId ? { item_list_id: i.listId } : {}),
    ...(i.listName ? { item_list_name: i.listName } : {}),
    ...(i.coupon ? { coupon: i.coupon } : {}),
  };
}

/** Kuruş → TL, 2 hane */
export const tl = (kurus: number) => Math.round(kurus) / 100;

export type ItemListRef = { id: string; name: string };

/** Ürün kartının GA4 öğesi (view_item_list ve select_item aynı biçimi kullanır) */
export const cardGaItem = (p: CardProduct, index?: number, list?: ItemListRef) =>
  gaItem({ sku: p.sku, name: p.name, variant: p.variantName, category: p.category, priceKurus: p.priceKurus, index, listId: list?.id, listName: list?.name });

/** Sepet satırının GA4 öğesi (add_to_cart, remove_from_cart, view_cart, begin_checkout) */
export const cartGaItem = (l: { sku?: string | null; name: string; variantName?: string | null; category?: string | null; unitKurus: number; quantity: number }, quantity = l.quantity, coupon?: string | null) =>
  gaItem({ sku: l.sku, name: l.name, variant: l.variantName, category: l.category, priceKurus: l.unitKurus, quantity, coupon });
