import "server-only";
import { db } from "./db";
import { abs } from "./seo";
import { publishedWhere } from "./services/catalog";

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

type Entry = { loc: string; lastmod?: Date; images?: { loc: string; title?: string }[] };

export function urlset(entries: Entry[]) {
  const body = entries.map((e) => `<url><loc>${esc(abs(e.loc))}</loc>${e.lastmod ? `<lastmod>${e.lastmod.toISOString()}</lastmod>` : ""}${(e.images ?? []).map((i) => `<image:image><image:loc>${esc(abs(i.loc))}</image:loc>${i.title ? `<image:title>${esc(i.title)}</image:title>` : ""}</image:image>`).join("")}</url>`).join("");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${body}</urlset>`;
}

export const SITEMAPS = ["urunler", "kategoriler", "blog", "sayfalar"] as const;
export type SitemapKind = (typeof SITEMAPS)[number];

export async function sitemapEntries(kind: SitemapKind): Promise<Entry[]> {
  const now = new Date();
  if (kind === "urunler") {
    const ps = await db.product.findMany({ where: { ...publishedWhere(now), noindex: false }, select: { slug: true, name: true, updatedAt: true, images: { orderBy: { sortOrder: "asc" }, take: 5, select: { alt: true, media: { select: { url: true } } } } }, orderBy: { updatedAt: "desc" } });
    return ps.map((p) => ({ loc: `/urun/${p.slug}`, lastmod: p.updatedAt, images: p.images.map((i) => ({ loc: i.media.url, title: i.alt || p.name })) }));
  }
  if (kind === "kategoriler") {
    const cs = await db.category.findMany({ where: { archivedAt: null, active: true, noindex: false }, select: { slug: true, updatedAt: true } });
    return [{ loc: "/urunler" }, ...cs.map((c) => ({ loc: `/koleksiyonlar/${c.slug}`, lastmod: c.updatedAt }))];
  }
  if (kind === "blog") {
    const bs = await db.blogPost.findMany({ where: { noindex: false, OR: [{ status: "PUBLISHED" }, { status: "SCHEDULED", publishAt: { lte: now } }] }, select: { slug: true, updatedAt: true, title: true, cover: { select: { url: true } } } });
    return [{ loc: "/blog" }, ...bs.map((b) => ({ loc: `/blog/${b.slug}`, lastmod: b.updatedAt, images: b.cover ? [{ loc: b.cover.url, title: b.title }] : [] }))];
  }
  const pages = await db.page.findMany({ where: { status: "PUBLISHED", noindex: false, legalDraft: false }, select: { key: true, slug: true, updatedAt: true } });
  return [{ loc: "/" }, { loc: "/iletisim" }, ...pages.map((p) => ({ loc: p.key === "hikayemiz" ? "/hikayemiz" : `/sayfa/${p.slug}`, lastmod: p.updatedAt }))];
}

export { esc as xmlEscape };
