import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { timingSafeEqual } from "node:crypto";
import { requireStaff } from "@/lib/admin-auth";
import { saveSecrets } from "@/lib/secrets";
import { getSetting, setSetting } from "@/lib/settings";
import { audit } from "@/lib/audit";
import { checkProperty, exchangeCode } from "@/lib/integrations/search-console";

export const dynamic = "force-dynamic";
const back = (q: string) => new NextResponse(null, { status: 303, headers: { Location: `/admin/seo?${q}#search-console` } });
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Google OAuth dönüşü: durum doğrulanır, yenileme anahtarı şifreli saklanır, mülk hemen kontrol edilir. */
export async function GET(req: NextRequest) {
  let staffId: string;
  try {
    const { staff } = await requireStaff("seo");
    if (staff.role !== "OWNER") return back(`hata=${encodeURIComponent("Google hesabını yalnızca işletme sahibi bağlayabilir")}`);
    staffId = staff.id;
  } catch { return back(`hata=${encodeURIComponent("Oturum gerekli")}`); }
  const jar = await cookies();
  const expected = jar.get("lv_gsc_state")?.value ?? "";
  jar.delete({ name: "lv_gsc_state", path: "/admin/seo/google" });
  const sp = req.nextUrl.searchParams;
  if (sp.get("error")) return back(`hata=${encodeURIComponent(`Google bağlantısı iptal edildi (${sp.get("error")})`)}`);
  const state = sp.get("state") ?? "", code = sp.get("code") ?? "";
  if (!expected || !state || !same(state, expected) || !code) return back(`hata=${encodeURIComponent("Google dönüşü doğrulanamadı; lütfen tekrar bağlanın")}`);
  try {
    const t = await exchangeCode(code);
    if (t.refreshToken) await saveSecrets({ GSC_REFRESH_TOKEN: t.refreshToken }, staffId);
    const seo = await getSetting("seo");
    const check = await checkProperty(seo.gscProperty || "sc-domain:lavionne.com", t.accessToken);
    await setSetting("seo", { gscApi: check });
    await audit({ staffId, action: "seo.gsc_connect", entity: "Setting", entityId: "seo", after: { property: seo.gscProperty, found: check.found, permission: check.permission } });
    const msg = !t.refreshToken ? "Google bağlandı ancak yenileme anahtarı gelmedi; Google hesabınızdan uygulama erişimini kaldırıp tekrar bağlanın"
      : check.owner ? "Google hesabı bağlandı: mülk doğrulanmış sahip olarak görünüyor" : check.found ? "Google hesabı bağlandı: mülke erişim var ama sahip değilsiniz" : "Google hesabı bağlandı ancak mülk bu hesapta bulunamadı";
    return back(`${check.owner && t.refreshToken ? "ok" : "hata"}=${encodeURIComponent(msg)}`);
  } catch (e) {
    return back(`hata=${encodeURIComponent(`Google bağlantısı kurulamadı: ${(e as Error).message}`.slice(0, 300))}`);
  }
}
