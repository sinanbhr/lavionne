import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/admin-auth";
import { fail } from "@/lib/http";
import { ORDER_LABELS } from "@/lib/commerce/state";
import { orderWhere } from "@/lib/admin/queries";
import { audit } from "@/lib/audit";
import { toCsv } from "@/lib/csv";

export async function GET(req: NextRequest) {
  try {
    const { staff } = await requireStaff("orders");
    const sp = Object.fromEntries(req.nextUrl.searchParams);
    const list = await db.order.findMany({ where: orderWhere(sp), orderBy: { placedAt: "desc" }, take: 10000, include: { customer: true } });
    await audit({ staffId: staff.id, action: "export.orders", entity: "Order", after: { count: list.length } });
    const csv = toCsv(["Sipariş", "Tarih", "Müşteri", "E-posta", "Durum", "Ara toplam", "İndirim", "Kargo", "KDV", "Toplam", "Test"], list.map((o) => [
      o.number, o.placedAt.toISOString(), o.customer.name, o.customer.email, ORDER_LABELS[o.status],
      (o.subtotalKurus / 100).toFixed(2), (o.discountKurus / 100).toFixed(2), (o.shippingKurus / 100).toFixed(2), (o.taxKurus / 100).toFixed(2), (o.totalKurus / 100).toFixed(2), o.isTest ? "evet" : "hayır",
    ]));
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="siparisler-${new Date().toISOString().slice(0, 10)}.csv"`, "Cache-Control": "no-store" } });
  } catch (e) { return fail(e); }
}
