import { readFile } from "node:fs/promises";
import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCustomer, getStaffSession } from "@/lib/session";
import { invoiceFilePath } from "@/lib/services/invoices";
import { can } from "@/lib/rbac";

/** Fatura PDF: yalnızca siparişin sahibi müşteri veya sipariş yetkili personel indirebilir. */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const inv = await db.invoice.findUnique({ where: { id }, include: { order: { select: { customerId: true, number: true } } } });
  if (!inv || inv.status !== "ISSUED" || inv.provider !== "manual") return new NextResponse("Bulunamadı", { status: 404 });
  const [c, staff] = await Promise.all([getCustomer(), getStaffSession()]);
  const okStaff = !!staff && (!staff.staff.mfaEnabled || staff.mfaPassed) && (can(staff.staff.role, staff.staff.permissions, "orders") || can(staff.staff.role, staff.staff.permissions, "finance"));
  if (!okStaff && c?.id !== inv.order.customerId) return new NextResponse("Bulunamadı", { status: 404 });
  let buf: Buffer;
  try { buf = await readFile(invoiceFilePath(inv.id)); } catch { return new NextResponse("Dosya bulunamadı", { status: 404 }); }
  return new NextResponse(new Uint8Array(buf), { headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="${inv.kind === "IADE" ? "iade-faturasi" : "fatura"}-${inv.order.number}.pdf"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" } });
}
