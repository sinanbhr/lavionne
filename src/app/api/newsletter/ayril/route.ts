import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { siteUrl } from "@/lib/env";

/** Tek tıkla abonelikten ayrılma (List-Unsubscribe uyumlu GET/POST). */
async function handle(req: NextRequest) {
  const t = req.nextUrl.searchParams.get("t") ?? "";
  const sub = t ? await db.newsletterSubscriber.findUnique({ where: { unsubToken: t } }) : null;
  if (sub && sub.status !== "UNSUBSCRIBED") {
    await db.newsletterSubscriber.update({ where: { id: sub.id }, data: { status: "UNSUBSCRIBED", unsubscribedAt: new Date(), iysSynced: false } });
    await db.consentRecord.create({ data: { email: sub.email, kind: "MARKETING_EMAIL", granted: false, source: "unsubscribe" } });
  }
  return NextResponse.redirect(`${siteUrl()}/?bulten=ayrildi#bulten`);
}
export const GET = handle;
export const POST = handle;
