import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { safeTarget } from "@/lib/services/newsletter";

/** Bülten bağlantı tıklaması: sayar ve yalnızca kendi sitemize yönlendirir. */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const target = safeTarget(req.nextUrl.searchParams.get("u"));
  if (/^[a-z0-9]{20,40}$/.test(id)) {
    const now = new Date();
    await db.newsletterDelivery.updateMany({ where: { id }, data: { clicks: { increment: 1 } } }).catch(() => null);
    await db.newsletterDelivery.updateMany({ where: { id, clickedAt: null }, data: { clickedAt: now } }).catch(() => null);
    await db.newsletterDelivery.updateMany({ where: { id, openedAt: null }, data: { openedAt: now } }).catch(() => null);
  }
  return NextResponse.redirect(target, 302);
}
