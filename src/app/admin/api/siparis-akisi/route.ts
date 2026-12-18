import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/admin-auth";
import { fail } from "@/lib/http";
import { newOrdersSince } from "@/lib/services/order-queue";

export const dynamic = "force-dynamic";

/** Yönetim paneli canlı sipariş akışı: ?son=<ISO> sonrasında ödemesi onaylanan siparişler. */
export async function GET(req: Request) {
  try {
    await requireStaff("orders");
    const raw = new URL(req.url).searchParams.get("son");
    const t = raw ? new Date(raw) : new Date();
    const since = Number.isNaN(t.getTime()) ? new Date() : new Date(Math.max(t.getTime(), Date.now() - 24 * 3600e3));
    return NextResponse.json(await newOrdersSince(since), { headers: { "Cache-Control": "no-store" } });
  } catch (e) { return fail(e); }
}
