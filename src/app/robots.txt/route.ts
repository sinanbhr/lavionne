import { indexingAllowed } from "@/lib/env";
import { abs } from "@/lib/seo";

export const dynamic = "force-dynamic";

export function GET() {
  const body = indexingAllowed()
    ? ["User-agent: *", "Allow: /", "Disallow: /admin", "Disallow: /api/", "Disallow: /hesabim", "Disallow: /sepetim", "Disallow: /odeme", "Disallow: /arama", "Disallow: /*?*sirala=", "", `Sitemap: ${abs("/sitemap.xml")}`].join("\n")
    : ["# Staging / geliştirme ortamı — arama motorlarına kapalı", "User-agent: *", "Disallow: /"].join("\n");
  return new Response(body + "\n", { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
