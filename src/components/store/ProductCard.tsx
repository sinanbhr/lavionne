"use client";
import Link from "next/link";
import { useStore } from "./StoreProvider";
import { formatTRY } from "@/lib/money";

export type CardProduct = {
  id: string; slug: string; name: string; category: string | null; image: string | null; imageAlt: string;
  priceKurus: number; originalKurus: number | null; variantId: string | null; inStock: boolean;
  rating: { avg: number; count: number } | null;
};

export function Stars({ avg }: { avg: number }) {
  const full = Math.round(avg);
  return <span className="stars" aria-hidden="true">{"★★★★★".slice(0, full)}{"☆☆☆☆☆".slice(0, 5 - full)}</span>;
}

export function ProductCard({ p, priority = false }: { p: CardProduct; priority?: boolean }) {
  const { favorites, toggleFavorite, addToCart } = useStore();
  const saved = favorites.has(p.id);
  const href = `/urun/${p.slug}`;
  return (
    <article className="product">
      <div className="product-photo lv-wm">
        <Link href={href}>{p.image ? <img src={p.image} alt={p.imageAlt} loading={priority ? "eager" : "lazy"} width={1024} height={1024} /> : null}</Link>
        <button aria-label={saved ? "Favorilerden çıkar" : "Favorilere ekle"} aria-pressed={saved} className={saved ? "saved" : ""} onClick={() => toggleFavorite(p.id)}>{saved ? "♥︎" : "♡"}</button>
      </div>
      <div className="product-meta">
        <div>
          <div className="eyebrow">{p.category ?? ""}</div>
          <h3><Link href={href}>{p.name}</Link></h3>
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
