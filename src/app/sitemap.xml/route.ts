import { abs } from "@/lib/seo";
import { SITEMAPS } from "@/lib/sitemap";

export const dynamic = "force-dynamic";

export function GET() {
  const now = new Date().toISOString();
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${SITEMAPS.map((s) => `<sitemap><loc>${abs(`/sitemaps/${s}.xml`)}</loc><lastmod>${now}</lastmod></sitemap>`).join("")}</sitemapindex>`;
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=900" } });
}
