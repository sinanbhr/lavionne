import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Sağlık kontrolü: veritabanı + kuyruk durumu. Gizli bilgi içermez. */
export async function GET() {
  const started = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
    const [dead, pending] = await Promise.all([db.job.count({ where: { status: "DEAD" } }), db.job.count({ where: { status: "PENDING", runAt: { lt: new Date(Date.now() - 10 * 60_000) } } })]);
    return NextResponse.json({ status: "ok", db: "ok", env: process.env.APP_ENV ?? "development", queue: { dead, stalePending: pending }, ms: Date.now() - started }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "error", db: "unreachable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
