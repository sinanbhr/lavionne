"use client";
import Link from "next/link";
import { useStore } from "./StoreProvider";
import { formatTRY } from "@/lib/money";
import { trackEvent } from "./Consent";
import { cardGaItem, type ItemListRef } from "./ga";

export type CardProduct = {
  id: string; slug: string; name: string; category: string | null; image: string | null; imageAlt: string;
  priceKurus: number; originalKurus: number | null; variantId: string | null; sku?: string | null; variantName?: string | null; inStock: boolean;
  rating: { avg: number; count: number } | null;
};

export function Stars({ avg }: { avg: number }) {
  const full = Math.round(avg);
  return <span className="stars" aria-hidden="true">{"★★★★★".slice(0, full)}{"☆☆☆☆☆".slice(0, 5 - full)}</span>;
}

export function ProductCard({ p, priority = false, list, index }: { p: CardProduct; priority?: boolean; list?: ItemListRef; index?: number }) {
  const { favorites, toggleFavorite, addToCart } = useStore();
  const saved = favorites.has(p.id);
  const href = `/urun/${p.slug}`;
  // select_item: listeden ürüne tıklama (yalnızca liste bilgisi verilen yerlerde)
  const select = list ? () => trackEvent("select_item", { item_list_id: list.id, item_list_name: list.name, items: [cardGaItem(p, index, list)] }) : undefined;
  return (
    <article className="product">
      <div className="product-photo lv-wm">
        <Link href={href} onClick={select}>{p.image ? <img src={p.image} alt={p.imageAlt} loading={priority ? "eager" : "lazy"} width={1024} height={1024} /> : null}</Link>
        <button aria-label={saved ? "Favorilerden çıkar" : "Favorilere ekle"} aria-pressed={saved} className={saved ? "saved" : ""} onClick={() => toggleFavorite(p.id)}>{saved ? "♥︎" : "♡"}</button>
      </div>
      <div className="product-meta">
        <div>
          <div className="eyebrow">{p.category ?? ""}</div>
          <h3><Link href={href} onClick={select}>{p.name}</Link></h3>
        </div>
        <span className="price">
          {p.originalKurus ? <s className="muted small" style={{ marginRight: 6 }}>{formatTRY(p.originalKurus)}</s> : null}
          {formatTRY(p.priceKurus)}
        </span>
      </div>
      <div className="ratingrow">
        {p.rating && p.rating.count > 0
          ? <><Stars avg={p.rating.avg} /><span className="muted small">{p.rating.avg.toFixed(1).replace(".", ",")} · {p.rating.count} değerlendirme</span></>
          : <span className="muted small">Henüz yorum yok</span>}
      </div>
      {p.inStock && p.variantId
        ? <button className="add" onClick={() => addToCart(p.variantId!)}>Sepete ekle + </button>
        : <button className="add" disabled aria-disabled="true">Tükendi</button>}
    </article>
  );
}
