import Link from "next/link";
import { db } from "@/lib/db";
import { breadcrumbLd, pageMeta } from "@/lib/seo";
import { Breadcrumb } from "@/components/store/Listing";
import { JsonLd } from "@/components/store/JsonLd";

export const metadata = pageMeta({ title: "Journal — Dekorasyon, Mum Bakımı ve İlham", description: "LA VIONNE Journal: yaşam alanınıza sanat katmak için dekorasyon notları, mum bakımı rehberleri ve hediye fikirleri.", path: "/blog" });

export default async function BlogIndex() {
  const posts = await db.blogPost.findMany({ where: { OR: [{ status: "PUBLISHED" }, { status: "SCHEDULED", publishAt: { lte: new Date() } }] }, orderBy: { publishAt: "desc" }, include: { cover: true } });
  return (
    <div className="wrap lv-page">
      <JsonLd data={breadcrumbLd([{ name: "Ana sayfa", path: "/" }, { name: "Journal", path: "/blog" }])} />
      <Breadcrumb items={[{ name: "Ana sayfa", href: "/" }, { name: "Journal" }]} />
      <section className="section" style={{ paddingTop: 12 }}>
        <div className="section-head"><div><div className="eyebrow">LAVIONNE JOURNAL / BLOG</div><h1>İlham veren notlar.</h1></div></div>
        {posts.length ? (
          <div className="journal">
            {posts.map((a) => (
              <article className="article" key={a.id}>
                <Link href={`/blog/${a.slug}`}>
                  <div className="photo">{a.cover ? <img alt={a.coverAlt ?? a.title} height={1024} loading="lazy" src={a.cover.url} width={1024} /> : null}</div>
                  <div className="eyebrow">{a.category ?? "Journal"} · {a.readMinutes} dk okuma</div>
                  <h2 style={{ fontSize: "inherit" }}>{a.title}</h2>
                  <p>{a.excerpt}</p>
                  <span className="textlink">Yazıyı oku ↗︎</span>
                </Link>
              </article>
            ))}
          </div>
        ) : <p className="lv-empty">Yakında ilk yazılarımız burada.</p>}
      </section>
    </div>
  );
}
