import { db } from "@/lib/db";
import { abs } from "@/lib/seo";
import { getSetting } from "@/lib/settings";
import { publishedWhere } from "@/lib/services/catalog";
import { xmlEscape as esc } from "@/lib/sitemap";

export const dynamic = "force-dynamic";

const price = (k: number) => `${(k / 100).toFixed(2)} TRY`;

/** Google Merchant Center ürün feed'i (RSS 2.0 + g: namespace). Yalnızca yayındaki, görselli ve demo olmayan ürünler. */
export async function GET() {
  const [brand, shipping] = await Promise.all([getSetting("brand"), getSetting("shipping")]);
  const products = await db.product.findMany({
    where: { ...publishedWhere(), isDemo: process.env.APP_ENV === "production" ? false : undefined, images: { some: {} } },
    include: { category: true, images: { orderBy: { sortOrder: "asc" }, take: 10, include: { media: true } }, variants: { where: { active: true }, orderBy: { sortOrder: "asc" } } },
  });
  const items = products.flatMap((p) => p.variants.map((v) => {
    const avail = v.stock - v.reserved > 0 ? "in_stock" : "out_of_stock";
    const sale = v.salePriceKurus != null && v.salePriceKurus < v.priceKurus;
    const [first, ...rest] = p.images;
    return `<item>
<g:id>${esc(v.sku)}</g:id>${p.variants.length > 1 ? `<g:item_group_id>${esc(p.id)}</g:item_group_id>` : ""}
<g:title>${esc(p.variants.length > 1 ? `${p.name} - ${v.name}` : p.name)}</g:title>
<g:description>${esc((p.shortDesc || p.description || p.name).slice(0, 4900))}</g:description>
<g:link>${esc(abs(`/urun/${p.slug}${p.variants.length > 1 ? `?varyant=${encodeURIComponent(v.sku)}` : ""}`))}</g:link>
<g:image_link>${esc(abs(first!.media.url))}</g:image_link>${rest.map((i) => `<g:additional_image_link>${esc(abs(i.media.url))}</g:additional_image_link>`).join("")}
<g:availability>${avail}</g:availability>
<g:price>${price(v.priceKurus)}</g:price>${sale ? `<g:sale_price>${price(v.salePriceKurus!)}</g:sale_price>` : ""}
<g:brand>${esc(brand.name)}</g:brand>${v.barcode ? `<g:gtin>${esc(v.barcode)}</g:gtin>` : "<g:identifier_exists>no</g:identifier_exists>"}
<g:mpn>${esc(v.sku)}</g:mpn>
<g:condition>new</g:condition>${p.category ? `<g:product_type>${esc(p.category.name)}</g:product_type>` : ""}
<g:shipping><g:country>TR</g:country><g:price>${price((v.salePriceKurus ?? v.priceKurus) >= shipping.freeOverKurus ? 0 : shipping.flatKurus)}</g:price></g:shipping>
</item>`;
  }));
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0"><channel><title>${esc(brand.name)}</title><link>${esc(abs("/"))}</link><description>${esc(brand.tagline)}</description>\n${items.join("\n")}\n</channel></rss>`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
