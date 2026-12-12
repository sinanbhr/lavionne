import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
import { siteUrl } from "@/lib/env";

export async function GET(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t") ?? "";
  const sub = t ? await db.newsletterSubscriber.findFirst({ where: { confirmHash: sha256(t) } }) : null;
  if (sub) {
    await db.newsletterSubscriber.update({ where: { id: sub.id }, data: { status: "SUBSCRIBED", confirmHash: null, confirmedAt: new Date() } });
    await db.consentRecord.create({ data: { email: sub.email, kind: "MARKETING_EMAIL", granted: true, source: "newsletter", detail: { stage: "confirmed" } } });
  }
  return NextResponse.redirect(`${siteUrl()}/?bulten=${sub ? "onaylandi" : "gecersiz"}#bulten`);
}
