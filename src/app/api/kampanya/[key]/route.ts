import { NextResponse, type NextRequest } from "next/server";
import { getSetting } from "@/lib/settings";
import { PROMO_KEYS, safeHref, type PromoKey } from "@/lib/promos";
import { countPromo } from "@/lib/services/promos";

/** Kampanya tıklaması: sayar ve yalnızca panelde kayıtlı bağlantıya yönlendirir. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  if (!PROMO_KEYS.includes(key as PromoKey)) return NextResponse.redirect(new URL("/urunler", req.url));
  const p = (await getSetting("shopPromos"))[key as PromoKey];
  const href = safeHref(p?.href ?? "") ?? "/urunler";
  if (!/bot|crawl|spider|preview/i.test(req.headers.get("user-agent") ?? "")) await countPromo(key as PromoKey, "clicks");
  return NextResponse.redirect(href.startsWith("/") ? new URL(href, req.url) : href, 302);
}
