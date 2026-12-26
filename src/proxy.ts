import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";

/**
 * Next.js 16 proxy (eski adıyla middleware) — Node.js çalışma ortamında:
 * 1) Staging / geliştirme dışı önizleme ortamlarında HTTP Basic parola koruması + noindex
 * 2) Yönlendirme (301) ve kalıcı kaldırılan URL (410) tablosu (60 sn bellek önbelleği)
 * 3) Güvenlik başlıkları (CSP, HSTS, frame, referrer, permissions)
 */
type Rules = { redirects: Map<string, string>; gone: Set<string>; at: number };
let cache: Rules | null = null;

async function rules(): Promise<Rules> {
  if (cache && Date.now() - cache.at < 60_000) return cache;
  const [r, g] = await Promise.all([db.redirect.findMany({ select: { fromPath: true, toPath: true } }), db.goneUrl.findMany({ select: { path: true } })]);
  cache = { redirects: new Map(r.map((x) => [x.fromPath, x.toPath])), gone: new Set(g.map((x) => x.path)), at: Date.now() };
  return cache;
}

const env = () => process.env.APP_ENV ?? "development";

function csp(path = "") {
  const dev = process.env.NODE_ENV !== "production";
  // Kaynak: https://developers.google.com/tag-platform/security/guides/csp
  // GA4 (Ads özellikleriyle) + Google Ads dönüşüm/yeniden pazarlama + Tag Manager önizleme modu. Türkiye TLD'si: google.com.tr
  const gScript = "https://www.googletagmanager.com https://www.googleadservices.com https://www.google.com https://tagmanager.google.com https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://googleads.g.doubleclick.net https://google.com https://pagead2.googlesyndication.com";
  const gConnect = "https://www.googletagmanager.com https://*.google-analytics.com https://*.google.com https://*.google.com.tr https://*.g.doubleclick.net https://pagead2.googlesyndication.com https://www.googleadservices.com https://googleads.g.doubleclick.net https://www.google.com https://www.google.com.tr https://ad.doubleclick.net https://*.analytics.google.com https://google.com";
  // (Önceki izinler korunur: *.analytics.google.com GA4 bölgesel toplama uç noktası, google.com)
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""} ${gScript}`,
    "style-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://tagmanager.google.com https://fonts.googleapis.com",
    `img-src 'self' data: blob: https:`,
    "font-src 'self' data: https://fonts.gstatic.com",
    `connect-src 'self' ${gConnect}${dev ? " ws:" : ""}`,
    "frame-src 'self' https://www.paytr.com https://*.iyzipay.com https://td.doubleclick.net https://www.googletagmanager.com",
    "form-action 'self' https://*.iyzipay.com https://www.paytr.com",
    // E-posta önizlemeleri yalnızca kendi yönetim panelimizde çerçeve içinde gösterilebilir
    path.endsWith("-onizleme") ? "frame-ancestors 'self'" : "frame-ancestors 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

function secure(res: NextResponse, path: string) {
  res.headers.set("Content-Security-Policy", csp(path));
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", path.endsWith("-onizleme") ? "SAMEORIGIN" : "DENY");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=(self)");
  res.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  if (env() !== "development") res.headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  if (env() !== "production" || process.env.ALLOW_INDEXING !== "true" || path.startsWith("/admin")) res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}

function needsAuth(path: string) {
  const creds = process.env.STAGING_BASIC_AUTH;
  if (!creds || env() === "production") return null;
  // Ödeme sağlayıcısı geri çağrıları ve sağlık kontrolü dışarıdan erişilebilir kalmalı
  if (path.startsWith("/api/payments/") || path === "/api/health") return null;
  // Yüklenen ürün görselleri (rastgele adlı) e-postalarda görünebilsin diye parolasız; sayfalar korunmaya devam eder
  if (path.startsWith("/media/u/")) return null;
  // Bülten takip pikseli/tıklama yönlendirmesi ve tek tıkla ayrılma (posta sağlayıcıları parola giremez)
  if (path.startsWith("/api/bulten/") || path === "/api/newsletter/ayril" || path === "/api/newsletter/onay") return null;
  return creds;
}

export async function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const creds = needsAuth(path);
  if (creds) {
    const h = req.headers.get("authorization") ?? "";
    const given = h.startsWith("Basic ") ? Buffer.from(h.slice(6), "base64").toString() : "";
    if (given !== creds) {
      return secure(new NextResponse("Staging ortamı parola korumalıdır.", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="LA VIONNE staging", charset="UTF-8"' } }), path);
    }
  }
  if ((req.method === "GET" || req.method === "HEAD") && !path.startsWith("/api/") && !path.startsWith("/admin") && !path.startsWith("/_next")) {
    try {
      const r = await rules();
      const norm = path.length > 1 ? path.replace(/\/+$/, "") : path;
      if (r.gone.has(norm)) return secure(new NextResponse("Bu sayfa kalıcı olarak kaldırıldı.", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8" } }), path);
      const to = r.redirects.get(norm);
      if (to) {
        void db.redirect.update({ where: { fromPath: norm }, data: { hits: { increment: 1 } } }).catch(() => {});
        const url = /^https:\/\//.test(to) ? new URL(to) : new URL(to + req.nextUrl.search, req.url);
        return secure(NextResponse.redirect(url, 301), path);
      }
    } catch (e) {
      console.error("proxy rules", e);
    }
  }
  return secure(NextResponse.next(), path);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|media/brand|media/demo|media/site).*)"],
};
