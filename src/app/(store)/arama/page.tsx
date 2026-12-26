import { db } from "@/lib/db";
import { listProducts } from "@/lib/services/catalog";
import { Listing } from "@/components/store/Listing";
import { pageMeta } from "@/lib/seo";

type SP = Promise<{ q?: string; sirala?: string; sayfa?: string }>;

export const metadata = pageMeta({ title: "Arama", path: "/arama", noindex: true });

export default async function SearchPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 80);
  const [res, categories] = await Promise.all([
    q ? listProducts({ q, sort: sp.sirala, page: Number(sp.sayfa ?? 1) || 1 }) : Promise.resolve({ items: [], total: 0, page: 1, pages: 1 }),
    db.category.findMany({ where: { active: true, archivedAt: null }, orderBy: { sortOrder: "asc" }, select: { slug: true, name: true } }),
  ]);
  return (
    <div className="wrap lv-page">
      <div className="eyebrow">ARAMA</div>
      <h1>{q ? <>“{q}”</> : "Ürün ara"}</h1>
      <form action="/arama" method="get" style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, maxWidth: 560, marginBottom: 24 }}>
        <input name="q" defaultValue={q} placeholder="Mum, vazo, obje…" aria-label="Ürün ara" />
        <button className="mini primary" type="submit">Ara</button>
      </form>
      <Listing basePath="/arama" query={q} items={res.items} page={res.page} pages={res.pages} total={res.total} sort={sp.sirala ?? ""} categories={categories} />
    </div>
  );
}
