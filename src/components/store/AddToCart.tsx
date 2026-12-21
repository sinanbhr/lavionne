"use client";
import { useState } from "react";
import { useStore } from "./StoreProvider";
import { trackEvent } from "./Consent";

export function AddToCart({ variantId, max, name, priceKurus, sku }: { variantId: string; max: number; name: string; priceKurus: number; sku: string }) {
  const { addToCart, openDrawer } = useStore();
  const [qty, setQty] = useState(1);
  if (max <= 0) return <button className="btn" disabled aria-disabled="true">Tükendi</button>;
  return (
    <div className="lv-qty">
      <div className="cart-stepper" role="group" aria-label="Ürün adedi">
        <button type="button" aria-label="Adedi azalt" disabled={qty <= 1} onClick={() => setQty(qty - 1)}>−</button>
        <output aria-live="polite">{qty}</output>
        <button type="button" aria-label="Adedi artır" disabled={qty >= Math.min(max, 20)} onClick={() => setQty(qty + 1)}>+</button>
      </div>
      <button className="btn" onClick={async () => {
        await addToCart(variantId, qty);
        trackEvent("add_to_cart", { currency: "TRY", value: (priceKurus * qty) / 100, items: [{ item_id: sku, item_name: name, price: priceKurus / 100, quantity: qty }] });
        openDrawer("cart");
      }}>Sepete ekle +</button>
    </div>
  );
}

export function FavoriteButton({ productId }: { productId: string }) {
  const { favorites, toggleFavorite } = useStore();
  const saved = favorites.has(productId);
  return <button className="add" aria-pressed={saved} onClick={() => toggleFavorite(productId)}>{saved ? "♥︎ Favorilerde" : "♡ Favorilere ekle"}</button>;
}
