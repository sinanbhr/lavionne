import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { requireStaff } from "@/lib/admin-auth";
import { getSetting } from "@/lib/settings";
import { PREVIEW_COOKIE } from "@/lib/themes";

export const dynamic = "force-dynamic";

/** Temayı yalnızca bu yönetici için mağazada gösterir (?tema=anahtar) veya önizlemeyi kapatır (?kapat=1). */
export async function GET(req: NextRequest) {
  try { await requireStaff("content"); } catch { return NextResponse.redirect(new URL("/admin/giris", req.url), 303); }
  const jar = await cookies();
  const key = req.nextUrl.searchParams.get("tema");
  if (req.nextUrl.searchParams.get("kapat") || !key) {
    jar.delete(PREVIEW_COOKIE);
    return new NextResponse(null, { status: 303, headers: { Location: `/admin/temalar?ok=${encodeURIComponent("Önizleme kapatıldı")}` } });
  }
  const { list } = await getSetting("themes");
  if (!list.some((t) => t.key === key)) return new NextResponse(null, { status: 303, headers: { Location: `/admin/temalar?hata=${encodeURIComponent("Tema bulunamadı")}` } });
  jar.set(PREVIEW_COOKIE, key, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 2 * 3600 });
  return new NextResponse(null, { status: 303, headers: { Location: "/" } });
}
