import { NextResponse } from "next/server";
import { safeEqual } from "@/lib/crypto";
import { adsOfflineConversionsCsv } from "@/lib/services/conversions";
import { cfg, loadSecrets } from "@/lib/secrets";

export const dynamic = "force-dynamic";

/**
 * Google Ads zamanlanmış yükleme (HTTPS) için çevrimdışı dönüşüm dosyası.
 * ADS_EXPORT_TOKEN tanımlı değilse kapalıdır (404). Bağlantı: /api/ads/donusumler?anahtar=<ADS_EXPORT_TOKEN>
 */
export async function GET(req: Request) {
  await loadSecrets();
  const token = cfg("ADS_EXPORT_TOKEN") ?? "";
  const given = new URL(req.url).searchParams.get("anahtar") ?? "";
  if (token.length < 24) return new NextResponse("Bulunamadı", { status: 404 });
  if (!safeEqual(given, token)) return new NextResponse("Yetkisiz", { status: 401 });
  const { csv } = await adsOfflineConversionsCsv(90);
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
