import { NextResponse, type NextRequest } from "next/server";
import { PROMO_KEYS, type PromoKey } from "@/lib/promos";
import { countPromo } from "@/lib/services/promos";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/session";

/** Kampanya alanı ekranda göründü (tarayıcı sendBeacon). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const origin = req.headers.get("origin");
  if (!PROMO_KEYS.includes(key as PromoKey) || (origin && new URL(origin).host !== req.headers.get("host"))) return new NextResponse(null, { status: 204 });
  if ((await rateLimit(`promo:${(await clientIp()) ?? "?"}`, 200, 3600)).ok) await countPromo(key as PromoKey, "views");
  return new NextResponse(null, { status: 204 });
}
