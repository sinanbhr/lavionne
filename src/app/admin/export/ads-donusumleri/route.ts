import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/admin-auth";
import { audit } from "@/lib/audit";
import { fail } from "@/lib/http";
import { adsOfflineConversionsCsv } from "@/lib/services/conversions";

/** Google Ads çevrimdışı dönüşüm dosyası (elle yükleme için). */
export async function GET() {
  try {
    const { staff } = await requireStaff("marketing");
    const { csv, count } = await adsOfflineConversionsCsv(90);
    await audit({ staffId: staff.id, action: "export.ads_conversions", entity: "Order", after: { count } });
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="google-ads-donusumler.csv"`, "Cache-Control": "no-store" } });
  } catch (e) { return fail(e); }
}
