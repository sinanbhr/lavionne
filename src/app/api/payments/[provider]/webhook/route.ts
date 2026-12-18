import { NextResponse, type NextRequest } from "next/server";
import { processWebhook } from "@/lib/services/webhooks";

/** Sağlayıcı webhook'u — imza doğrulaması zorunlu, tekrarlar idempotent. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!["iyzico", "paytr", "mock"].includes(provider)) return new NextResponse("not found", { status: 404 });
  const body = await req.text();
  try {
    const r = await processWebhook(provider, req.headers, body);
    // PayTR "OK" düz metin bekler
    if (provider === "paytr" && r.status === 200) return new NextResponse("OK", { status: 200 });
    return NextResponse.json({ result: r.message }, { status: r.status });
  } catch (e) {
    console.error("webhook", e);
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
}
