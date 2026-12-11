import { NextResponse, type NextRequest } from "next/server";
import { siteUrl } from "@/lib/env";
import { handleProviderReturn } from "@/lib/services/payments";

/**
 * Ödeme sağlayıcısının 3DS sonrası tarayıcı dönüşü (POST form). İstemci verisine güvenilmez:
 * token ile sağlayıcıdan sonuç sorgulanıp imzası doğrulanır. CSRF kontrolü uygulanmaz (dış kaynaklı POST).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const form = await req.formData().catch(() => null);
  const token = String(form?.get("token") ?? "");
  let orderNumber: string | null = null;
  try {
    if (provider === "iyzico" && token) orderNumber = (await handleProviderReturn("iyzico", token)).orderNumber;
  } catch (e) { console.error("callback", e); }
  return NextResponse.redirect(`${siteUrl()}/odeme/sonuc${orderNumber ? `?siparis=${orderNumber}` : ""}`, 303);
}
