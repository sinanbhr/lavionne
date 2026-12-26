import { SITEMAPS, sitemapEntries, urlset, type SitemapKind } from "@/lib/sitemap";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const kind = file.replace(/\.xml$/, "") as SitemapKind;
  if (!file.endsWith(".xml") || !SITEMAPS.includes(kind)) return new Response("Bulunamadı", { status: 404 });
  return new Response(urlset(await sitemapEntries(kind)), { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=900" } });
}
