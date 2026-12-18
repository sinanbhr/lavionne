import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/admin-auth";
import { fail } from "@/lib/http";
import { toCsv } from "@/lib/csv";

export async function GET() {
  try {
    await requireStaff("catalog");
    const vs = await db.productVariant.findMany({ include: { product: { include: { category: true } } }, orderBy: { product: { name: "asc" } } });
    const csv = toCsv(["Ürün", "Varyant", "SKU", "Barkod", "Kategori", "Durum", "Fiyat", "İndirimli", "Maliyet", "Stok", "Rezerve", "URL"], vs.map((v) => [
      v.product.name, v.name, v.sku, v.barcode, v.product.category?.name, v.product.status, (v.priceKurus / 100).toFixed(2), v.salePriceKurus != null ? (v.salePriceKurus / 100).toFixed(2) : "", v.costKurus != null ? (v.costKurus / 100).toFixed(2) : "", v.stock, v.reserved, `/urun/${v.product.slug}`,
    ]));
    return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="urunler.csv"`, "Cache-Control": "no-store" } });
  } catch (e) { return fail(e); }
}
