import Link from "next/link";
import { ProductCard } from "./ProductCard";
import { toCard } from "@/lib/services/cards";
import type { ProductCardData } from "@/lib/services/catalog";

const SORTS: [string, string][] = [["", "Önerilen"], ["yeni", "En yeniler"], ["fiyat-artan", "Fiyat: artan"], ["fiyat-azalan", "Fiyat: azalan"], ["ad", "Ada göre"]];

export function Listing({ basePath, items, page, pages, sort, total, categories, activeCategory, query }: {
  basePath: string; items: ProductCardData[]; page: number; pages: number; sort: string; total: number;
  categories: { slug: string; name: string }[]; activeCategory?: string; query?: string;
}) {
  const qs = (p: number, s = sort) => {
    const u = new URLSearchParams();
    if (query) u.set("q", query);
    if (s) u.set("sirala", s);
    if (p > 1) u.set("sayfa", String(p));
    const str = u.toString();
    return str ? `${basePath}?${str}` : basePath;
  };
  return (
    <>
      <div aria-label="Ürün kategorileri" className="filters">
        <Link className={`filter${!activeCategory ? " active" : ""}`} href="/urunler">Tümü</Link>
        {categories.map((c) => <Link key={c.slug} className={`filter${activeCategory === c.slug ? " active" : ""}`} href={`/koleksiyonlar/${c.slug}`}>{c.name}</Link>)}
      </div>
      <div className="lv-sortrow">
        <span className="muted small">{total} ürün</span>
        <form action={basePath} method="get">
          {query ? <input type="hidden" name="q" value={query} /> : null}
          <label className="small">Sırala{" "}
            <select name="sirala" defaultValue={sort} aria-label="Sıralama">
              {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>{" "}
          <button className="mini" type="submit">Uygula</button>
        </form>
      </div>
      {items.length ? <div className="products">{items.map((p, i) => <ProductCard key={p.id} p={toCard(p)} priority={i < 2} />)}</div> : <p className="lv-empty">Bu seçimde ürün bulunamadı.</p>}
      {pages > 1 ? (
        <nav className="lv-pagination" aria-label="Sayfalama">
          {page > 1 ? <Link href={qs(page - 1)} rel="prev">‹</Link> : null}
          {Array.from({ length: pages }, (_, i) => i + 1).map((n) => n === page ? <span key={n} className="current" aria-current="page">{n}</span> : <Link key={n} href={qs(n)}>{n}</Link>)}
          {page < pages ? <Link href={qs(page + 1)} rel="next">›</Link> : null}
        </nav>
      ) : null}
    </>
  );
}

export function Breadcrumb({ items }: { items: { name: string; href?: string }[] }) {
  return (
    <nav aria-label="Konum" className="lv-breadcrumb">
      {items.map((it, i) => (
        <span key={i}>{it.href ? <Link href={it.href}>{it.name}</Link> : <span aria-current="page">{it.name}</span>}{i < items.length - 1 ? " / " : ""}</span>
      ))}
    </nav>
  );
}
