import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/admin-auth";
import { audit } from "@/lib/audit";
import { fail } from "@/lib/http";
import { toCsv } from "@/lib/csv";

export async function GET() {
  try {
    const { staff } = await requireStaff("marketing");
    const list = await db.newsletterSubscriber.findMany({ where: { status: "SUBSCRIBED" }, orderBy: { confirmedAt: "desc" } });
    await audit({ staffId: staff.id, action: "export.newsletter", entity: "NewsletterSubscriber", after: { count: list.length } });
    const csv = toCsv(["E-posta", "Kaynak", "Onay tarihi", "İzin metni"], list.map((s) => [s.email, s.source, s.confirmedAt?.toISOString() ?? "", s.consentText]));
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="bulten-aboneleri.csv"`, "Cache-Control": "no-store" } });
  } catch (e) { return fail(e); }
}
