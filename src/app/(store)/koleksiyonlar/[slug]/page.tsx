import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { listProducts } from "@/lib/services/catalog";
import { Breadcrumb, Listing } from "@/components/store/Listing";
import { JsonLd } from "@/components/store/JsonLd";
import { breadcrumbLd, pageMeta } from "@/lib/seo";
import { livePromos } from "@/lib/services/promos";

type P = Promise<{ slug: string }>;
type SP = Promise<{ sirala?: string; sayfa?: string }>;

async function load(slug: string) {
  return db.category.findFirst({ where: { slug, active: true, archivedAt: null }, include: { image: true } });
}

export async function generateMetadata({ params, searchParams }: { params: P; searchParams: SP }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const c = await load(slug);
  if (!c) return {};
  return pageMeta({ title: c.seoTitle ?? `${c.name} Koleksiyonu`, description: c.seoDesc ?? c.description, path: `/koleksiyonlar/${c.slug}`, image: c.image?.url, noindex: c.noindex || !!sp.sirala || (!!sp.sayfa && sp.sayfa !== "1") });
}

export default async function CollectionPage({ params, searchParams }: { params: P; searchParams: SP }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const c = await load(slug);
  if (!c) notFound();
  const page = Number(sp.sayfa ?? 1) || 1;
  const [res, categories, promos] = await Promise.all([
    listProducts({ categorySlug: slug, sort: sp.sirala, page }),
    db.category.findMany({ where: { active: true, archivedAt: null }, orderBy: { sortOrder: "asc" }, select: { slug: true, name: true } }),
    livePromos({ kind: "kategori", slug }),
  ]);
  const path = `/koleksiyonlar/${c.slug}`;
  return (
    <div className="wrap lv-page">
      <JsonLd data={breadcrumbLd([{ name: "Ana sayfa", path: "/" }, { name: "Ürünler", path: "/urunler" }, { name: c.name, path }])} />
      <Breadcrumb items={[{ name: "Ana sayfa", href: "/" }, { name: "Ürünler", href: "/urunler" }, { name: c.name }]} />
      <section className="section shop" style={{ paddingTop: 12 }}>
        <div className="section-head"><div><div className="eyebrow">KOLEKSİYON</div><h1>{c.name}</h1>{c.description ? <p className="muted" style={{ maxWidth: 620 }}>{c.description}</p> : null}</div></div>
        <Listing basePath={path} items={res.items} page={res.page} pages={res.pages} total={res.total} sort={sp.sirala ?? ""} categories={categories} activeCategory={c.slug} promos={promos} list={{ id: `koleksiyon-${c.slug}`, name: c.name }} />
      </section>
    </div>
  );
}
