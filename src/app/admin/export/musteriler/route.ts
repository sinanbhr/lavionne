import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/admin-auth";
import { audit } from "@/lib/audit";
import { fail } from "@/lib/http";
import { toCsv } from "@/lib/csv";

export async function GET() {
  try {
    const { staff } = await requireStaff("customers");
    const list = await db.customer.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { orders: true } }, loyaltyAccount: true } });
    await audit({ staffId: staff.id, action: "export.customers", entity: "Customer", after: { count: list.length } });
    const csv = toCsv(["Ad", "E-posta", "Telefon", "Durum", "Segment", "Kayıt", "Sipariş", "Puan", "Demo"], list.map((c) => [c.name, c.email, c.phone, c.status, c.segment, c.createdAt.toISOString().slice(0, 10), c._count.orders, c.loyaltyAccount?.balance ?? 0, c.isDemo ? "evet" : ""]));
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="musteriler.csv"`, "Cache-Control": "no-store" } });
  } catch (e) { return fail(e); }
}
