import { db } from "@/lib/db";
import { listProducts } from "@/lib/services/catalog";
import { Breadcrumb, Listing } from "@/components/store/Listing";
import { JsonLd } from "@/components/store/JsonLd";
import { breadcrumbLd, pageMeta } from "@/lib/seo";
import { livePromos } from "@/lib/services/promos";

type SP = Promise<{ sirala?: string; sayfa?: string }>;

export async function generateMetadata({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const filtered = !!sp.sirala || (!!sp.sayfa && sp.sayfa !== "1");
  return pageMeta({ title: "Tüm Ürünler — Dekoratif Mumlar, Objeler ve Setler", description: "LA VIONNE dekoratif mum, heykelsi obje ve yaşam setleri koleksiyonunun tamamı.", path: "/urunler", noindex: filtered });
}

export default async function ProductsPage({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const page = Number(sp.sayfa ?? 1) || 1;
  const [res, categories, promos] = await Promise.all([
    listProducts({ sort: sp.sirala, page }),
    db.category.findMany({ where: { active: true, archivedAt: null }, orderBy: { sortOrder: "asc" }, select: { slug: true, name: true } }),
    livePromos({ kind: "urunler" }),
  ]);
  return (
    <div className="wrap lv-page">
      <JsonLd data={breadcrumbLd([{ name: "Ana sayfa", path: "/" }, { name: "Ürünler", path: "/urunler" }])} />
      <Breadcrumb items={[{ name: "Ana sayfa", href: "/" }, { name: "Ürünler" }]} />
      <section className="section shop" style={{ paddingTop: 12 }}>
        <div className="section-head"><div><div className="eyebrow">LAVIONNE SEÇKİSİ</div><h1>Tüm ürünler.</h1></div></div>
        <Listing basePath="/urunler" items={res.items} page={res.page} pages={res.pages} total={res.total} sort={sp.sirala ?? ""} categories={categories} promos={promos} />
      </section>
    </div>
  );
}
