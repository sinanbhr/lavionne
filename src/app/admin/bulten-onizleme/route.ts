import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/admin-auth";
import { renderPreview } from "@/lib/services/newsletter";

export const dynamic = "force-dynamic";

/** Yönetim: bülten kampanyasının görsel önizlemesi (takip bağlantıları olmadan). */
export async function GET(req: Request) {
  try { await requireStaff("marketing"); } catch { return new NextResponse("Yetkisiz", { status: 401 }); }
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const c = id ? await db.newsletterCampaign.findUnique({ where: { id } }) : null;
  if (!c) return new NextResponse("Kampanya yok", { status: 404 });
  const { html } = await renderPreview(c);
  return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
