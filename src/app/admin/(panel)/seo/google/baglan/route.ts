import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { requireStaff } from "@/lib/admin-auth";
import { randomToken } from "@/lib/crypto";
import { authUrl, gscConfigured } from "@/lib/integrations/search-console";

export const dynamic = "force-dynamic";
const back = (q: string) => new NextResponse(null, { status: 303, headers: { Location: `/admin/seo?${q}#search-console` } });

/** Google OAuth onay ekranına yönlendirir (yalnızca işletme sahibi). */
export async function GET() {
  try {
    const { staff } = await requireStaff("seo");
    if (staff.role !== "OWNER") return back(`hata=${encodeURIComponent("Google hesabını yalnızca işletme sahibi bağlayabilir")}`);
  } catch { return back(`hata=${encodeURIComponent("Oturum gerekli")}`); }
  if (!(await gscConfigured())) return back(`hata=${encodeURIComponent("Önce Yetkiler ve ayarlar → Entegrasyon bilgileri → Google Search Console alanlarını doldurun")}`);
  const state = randomToken(24);
  (await cookies()).set("lv_gsc_state", state, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/admin/seo/google", maxAge: 600 });
  return NextResponse.redirect(authUrl(state), 303);
}
