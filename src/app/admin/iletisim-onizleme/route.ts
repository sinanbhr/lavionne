import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/admin-auth";
import { renderEmail } from "@/lib/services/email-layout";
import { DEFAULT_TEMPLATES, renderTemplate } from "@/lib/services/templates";
import { siteUrl } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Yönetim: e-posta şablonunun görsel önizlemesi (en son siparişin verileriyle; sipariş yoksa örnek değerlerle). */
export async function GET(req: Request) {
  try { await requireStaff("communication"); } catch { return new NextResponse("Yetkisiz", { status: 401 }); }
  const key = new URL(req.url).searchParams.get("anahtar") ?? "verify";
  const row = await db.messageTemplate.findUnique({ where: { key_channel: { key, channel: "EMAIL" } } });
  const def = DEFAULT_TEMPLATES.find((t) => t.key === key && t.channel === "EMAIL");
  if (!row && !def) return new NextResponse("Şablon yok", { status: 404 });
  const o = await db.order.findFirst({ orderBy: { placedAt: "desc" }, include: { customer: true } });
  const vars = {
    ad: o?.customer.name ?? "Ayşe", siparisNo: o?.number ?? "LV-100123", tutar: "1.190,00 ₺", kod: "482915",
    link: `${siteUrl()}/hesabim`, takipNo: "1234567890", kargoFirmasi: "Yurtiçi Kargo", faturaNo: "LVA2026000001",
    urun: "Colonne Mum Seti", magaza: "LA VIONNE", slogan: "Her detay bir sanat.",
  };
  const html = await renderEmail(key, renderTemplate(row?.body ?? def!.body, vars), vars, { preview: true });
  return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
}
