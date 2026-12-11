import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { available, displayPrice, productCardInclude, publishedWhere, withRatings } from "@/lib/services/catalog";
import { toCard } from "@/lib/services/cards";
import { formatTRY } from "@/lib/money";
import { getSetting } from "@/lib/settings";
import { abs, breadcrumbLd, pageMeta } from "@/lib/seo";
import { Breadcrumb } from "@/components/store/Listing";
import { JsonLd } from "@/components/store/JsonLd";
import { ProductCard, Stars } from "@/components/store/ProductCard";
import { AddToCart, FavoriteButton } from "@/components/store/AddToCart";
import { TrackOnce } from "@/components/store/Analytics";

type P = Promise<{ slug: string }>;
type SP = Promise<{ varyant?: string }>;

async function load(slug: string) {
  return db.product.findFirst({
    where: { slug, ...publishedWhere() },
    include: {
      category: true,
      images: { orderBy: { sortOrder: "asc" }, include: { media: true } },
      variants: { where: { active: true }, orderBy: { sortOrder: "asc" } },
      reviews: { where: { status: "PUBLISHED" }, orderBy: { createdAt: "desc" }, take: 20, include: { customer: { select: { name: true } } } },
    },
  });
}

export async function generateMetadata({ params }: { params: P }) {
  const { slug } = await params;
  const p = await load(slug);
  if (!p) return {};
  return pageMeta({ title: p.seoTitle ?? p.name, description: p.seoDesc ?? p.shortDesc, path: `/urun/${p.slug}`, image: p.images[0]?.media.url, noindex: p.noindex });
}

export default async function ProductPage({ params, searchParams }: { params: P; searchParams: SP }) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const p = await load(slug);
  if (!p) notFound();
  const shipping = await getSetting("shipping");
  const variant = p.variants.find((v) => v.sku === sp.varyant) ?? p.variants.find((v) => available(v) > 0) ?? p.variants[0];
  const price = variant ? displayPrice({ variants: [variant] }) : { current: 0, original: null };
  const stock = variant ? available(variant) : 0;
  const ratingCount = p.reviews.length;
  const ratingAvg = ratingCount ? p.reviews.reduce((a, r) => a + r.rating, 0) / ratingCount : 0;
  const related = await withRatings(await db.product.findMany({ where: { ...publishedWhere(), categoryId: p.categoryId, id: { not: p.id } }, include: productCardInclude, take: 3 }));
  const path = `/urun/${p.slug}`;
  const crumbs = [{ name: "Ana sayfa", path: "/" }, ...(p.category ? [{ name: p.category.name, path: `/koleksiyonlar/${p.category.slug}` }] : [{ name: "Ürünler", path: "/urunler" }]), { name: p.name, path }];

  const productLd = {
    "@context": "https://schema.org", "@type": "Product", name: p.name, description: p.shortDesc ?? p.description ?? undefined,
    image: p.images.map((i) => abs(i.media.url)), sku: variant?.sku, gtin13: variant?.barcode && /^\d{13}$/.test(variant.barcode) ? variant.barcode : undefined,
    brand: { "@type": "Brand", name: "LA VIONNE" }, category: p.category?.name,
    offers: p.variants.map((v) => {
      const vp = displayPrice({ variants: [v] });
      return {
        "@type": "Offer", url: abs(`${path}?varyant=${encodeURIComponent(v.sku)}`), sku: v.sku, priceCurrency: "TRY", price: (vp.current / 100).toFixed(2),
        availability: available(v) > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock", itemCondition: "https://schema.org/NewCondition",
        shippingDetails: { "@type": "OfferShippingDetails", shippingRate: { "@type": "MonetaryAmount", value: (shipping.flatKurus / 100).toFixed(2), currency: "TRY" }, shippingDestination: { "@type": "DefinedRegion", addressCountry: "TR" } },
      };
    }),
    // Yalnızca yayımlanmış gerçek yorumlar varsa
    ...(ratingCount > 0 ? {
      aggregateRating: { "@type": "AggregateRating", ratingValue: ratingAvg.toFixed(1), reviewCount: ratingCount, bestRating: 5, worstRating: 1 },
      review: p.reviews.slice(0, 5).map((r) => ({ "@type": "Review", reviewRating: { "@type": "Rating", ratingValue: r.rating, bestRating: 5 }, author: { "@type": "Person", name: r.customer.name.split(" ")[0] }, reviewBody: r.body, datePublished: r.createdAt.toISOString().slice(0, 10) })),
    } : {}),
  };

  return (
    <div className="wrap lv-page">
      <JsonLd data={[productLd, breadcrumbLd(crumbs)]} />
      <TrackOnce name="view_item" params={{ currency: "TRY", value: price.current / 100, items: [{ item_id: variant?.sku, item_name: p.name, item_category: p.category?.name, price: price.current / 100 }] }} />
      <Breadcrumb items={crumbs.map((c, i) => ({ name: c.name, href: i < crumbs.length - 1 ? c.path : undefined }))} />
      <div className="lv-pdp" style={{ marginTop: 18 }}>
        <div className="lv-pdp-gallery">
          {p.images[0] ? <img src={p.images[0].media.url} alt={p.images[0].alt} width={1024} height={1024} fetchPriority="high" /> : null}
          {p.images.length > 1 ? (
            <div className="lv-pdp-thumbs">{p.images.slice(1).map((im) => <img key={im.id} src={im.media.url} alt={im.alt} width={512} height={512} loading="lazy" />)}</div>
          ) : null}
        </div>
        <div className="lv-pdp-info">
          <div className="eyebrow">{p.category?.name ?? "LAVIONNE"}</div>
          <h1 style={{ margin: 0 }}>{p.name}</h1>
          <div className="price">
            {price.original ? <s className="muted" style={{ fontSize: 18, marginRight: 8 }}>{formatTRY(price.original)}</s> : null}
            {formatTRY(price.current)}
            <span className="muted small" style={{ display: "block", fontSize: 11 }}>KDV dahil</span>
          </div>
          <div className="ratingrow">
            {ratingCount ? <><Stars avg={ratingAvg} /><a href="#yorumlar" className="small">{ratingAvg.toFixed(1).replace(".", ",")} · {ratingCount} değerlendirme</a></> : <span className="muted small">Henüz yorum yok</span>}
          </div>
          {p.shortDesc ? <p style={{ lineHeight: 1.7 }}>{p.shortDesc}</p> : null}
          {p.variants.length > 1 ? (
            <div>
              <div className="small" style={{ marginBottom: 8 }}>Seçenek</div>
              <div className="lv-variants">
                {p.variants.map((v) => <Link key={v.id} className={v.id === variant?.id ? "active" : ""} href={`${path}?varyant=${encodeURIComponent(v.sku)}`} scroll={false} replace>{v.name}{available(v) <= 0 ? " · tükendi" : ""}</Link>)}
              </div>
            </div>
          ) : null}
          <p className="small muted">{stock > 0 ? (stock <= (variant?.lowStockAt ?? 3) ? `Son ${stock} adet` : "Stokta") : "Stokta yok"} · {variant?.sku}</p>
          {variant ? <AddToCart variantId={variant.id} max={stock} name={p.name} priceKurus={price.current} sku={variant.sku} /> : null}
          <FavoriteButton productId={p.id} />
          <p className="small">{shipping.estimate}. {formatTRY(shipping.freeOverKurus)} ve üzeri siparişlerde kargo ücretsiz.</p>
          <div className="lv-details">
            {p.description ? <details open><summary>Ürün açıklaması</summary><div className="lv-prose" style={{ marginTop: 10, whiteSpace: "pre-line" }}>{p.description}</div></details> : null}
            {p.careInfo ? <details><summary>Kullanım ve bakım</summary><p style={{ marginTop: 10, whiteSpace: "pre-line" }}>{p.careInfo}</p></details> : null}
            <details><summary>Teslimat ve iade</summary><p style={{ marginTop: 10, whiteSpace: "pre-line" }}>{p.deliveryInfo ?? shipping.estimate}. <Link href="/sayfa/teslimat-ve-iade">Teslimat ve iade koşulları ↗</Link></p></details>
          </div>
        </div>
      </div>

      <section className="section" id="yorumlar">
        <div className="section-head"><div><div className="eyebrow">DEĞERLENDİRMELER</div><h2>Ürün değerlendirmeleri.</h2></div></div>
        {ratingCount ? (
          <div className="lv-reviews">
            {p.reviews.map((r) => (
              <article className="lv-review" key={r.id}>
                <div><Stars avg={r.rating} /><strong>{r.title ?? ""}</strong></div>
                <p style={{ margin: "8px 0" }}>{r.body}</p>
                <p className="small muted">{r.customer.name.split(" ")[0]} · Doğrulanmış alıcı · {r.createdAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}</p>
              </article>
            ))}
          </div>
        ) : <p className="muted">Henüz yayınlanan yorum yok.</p>}
        <p className="small muted" style={{ marginTop: 12 }}>Yalnızca bu ürünü satın alıp teslim almış müşterilerimiz değerlendirme yapabilir.</p>
      </section>

      {related.length ? (
        <section className="section">
          <div className="section-head"><div><div className="eyebrow">LAVIONNE SEÇKİSİ</div><h2>Bunları da sevebilirsiniz.</h2></div></div>
          <div className="products">{related.map((r) => <ProductCard key={r.id} p={toCard(r)} />)}</div>
        </section>
      ) : null}
    </div>
  );
}
