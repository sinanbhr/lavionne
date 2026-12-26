import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { abs, breadcrumbLd, pageMeta } from "@/lib/seo";
import { Breadcrumb } from "@/components/store/Listing";
import { JsonLd } from "@/components/store/JsonLd";
import { RichText } from "@/components/store/RichText";
import { TrackedCards } from "@/components/store/ItemList";
import { productCardInclude, publishedWhere, withRatings } from "@/lib/services/catalog";
import { toCard } from "@/lib/services/cards";

type P = Promise<{ slug: string }>;
async function load(slug: string) {
  return db.blogPost.findFirst({ where: { slug, OR: [{ status: "PUBLISHED" }, { status: "SCHEDULED", publishAt: { lte: new Date() } }] }, include: { cover: true } });
}

export async function generateMetadata({ params }: { params: P }) {
  const a = await load((await params).slug);
  if (!a) return {};
  return pageMeta({ title: a.seoTitle ?? a.title, description: a.seoDesc ?? a.excerpt, path: `/blog/${a.slug}`, image: a.cover?.url, noindex: a.noindex, type: "article" });
}

export default async function BlogPostPage({ params }: { params: P }) {
  const a = await load((await params).slug);
  if (!a) notFound();
  const related = a.relatedProductIds.length ? await withRatings(await db.product.findMany({ where: { ...publishedWhere(), id: { in: a.relatedProductIds } }, include: productCardInclude })) : [];
  const path = `/blog/${a.slug}`;
  return (
    <div className="wrap lv-page">
      <JsonLd data={[
        { "@context": "https://schema.org", "@type": "Article", headline: a.title, description: a.excerpt ?? undefined, image: a.cover ? [abs(a.cover.url)] : undefined, datePublished: (a.publishAt ?? a.createdAt).toISOString(), dateModified: a.updatedAt.toISOString(), author: { "@type": a.author ? "Person" : "Organization", name: a.author ?? "LA VIONNE" }, publisher: { "@type": "Organization", name: "LA VIONNE" }, mainEntityOfPage: abs(path), inLanguage: "tr-TR" },
        breadcrumbLd([{ name: "Ana sayfa", path: "/" }, { name: "Journal", path: "/blog" }, { name: a.title, path }]),
      ]} />
      <Breadcrumb items={[{ name: "Ana sayfa", href: "/" }, { name: "Journal", href: "/blog" }, { name: a.title }]} />
      <article style={{ marginTop: 18 }}>
        <div className="eyebrow">{a.category ?? "Journal"} · {a.readMinutes} dk okuma</div>
        <h1>{a.title}</h1>
        <p className="small muted">{a.author ? `${a.author} · ` : ""}{(a.publishAt ?? a.createdAt).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric" })}</p>
        {a.cover ? <img src={a.cover.url} alt={a.coverAlt ?? a.title} width={1024} height={1024} style={{ width: "100%", maxWidth: 900, height: "auto", aspectRatio: "1.4", objectFit: "cover", borderRadius: 18, margin: "20px 0" }} fetchPriority="high" /> : null}
        <RichText source={a.body} />
      </article>
      {related.length ? (
        <section className="section">
          <div className="section-head"><div><div className="eyebrow">YAZIDAKİ PARÇALAR</div><h2>İlgili ürünler.</h2></div></div>
          <div className="products"><TrackedCards list={{ id: "blog-urunler", name: "Blog · Ürünler" }} items={related.map(toCard)} /></div>
        </section>
      ) : null}
    </div>
  );
}
