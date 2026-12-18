import Link from "next/link";
import type { Prisma, StockMovementType } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { MOVEMENT_LABELS } from "@/lib/services/product-admin";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { bulkStock } from "../actions";

const PER = 50;
const DAYS = [7, 30, 90, 365] as const;
const since = (d: number) => new Date(Date.now() - d * 864e5);

export default async function StockPage({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("catalog");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const days = DAYS.includes(Number(sp.gun) as never) ? Number(sp.gun) : 30;
  const q = sp.q?.trim();
  const where: Prisma.StockMovementWhereInput = {
    createdAt: { gte: since(days) },
    ...(sp.tur && sp.tur in MOVEMENT_LABELS ? { type: sp.tur as StockMovementType } : { type: { not: "RESERVATION" } }),
    ...(q ? { variant: { OR: [{ sku: { contains: q, mode: "insensitive" } }, { product: { name: { contains: q, mode: "insensitive" } } }] } } : {}),
  };
  const [total, list, low] = await Promise.all([
    db.stockMovement.count({ where }),
    db.stockMovement.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER, take: PER, include: { variant: { include: { product: { select: { id: true, name: true } } } } } }),
    db.$queryRaw<{ id: string; productId: string; name: string; variant: string; sku: string; stock: number; reserved: number; lowStockAt: number }[]>`
      SELECT v."id", p."id" AS "productId", p."name", v."name" AS variant, v."sku", v."stock", v."reserved", v."lowStockAt"
      FROM "ProductVariant" v JOIN "Product" p ON p."id" = v."productId"
      WHERE v."active" AND p."archivedAt" IS NULL AND p."status" <> 'ARCHIVED' AND (v."stock" - v."reserved") <= v."lowStockAt"
      ORDER BY (v."stock" - v."reserved") ASC, p."name" LIMIT 100`,
  ]);
  const staffIds = [...new Set(list.map((m) => m.staffId).filter(Boolean))] as string[];
  const staff = staffIds.length ? await db.staffUser.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }) : [];
  const orderIds = [...new Set(list.map((m) => m.orderId).filter(Boolean))] as string[];
  const orders = orderIds.length ? await db.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, number: true } }) : [];
  const params = { q, tur: sp.tur, gun: String(days) };

  return (
    <>
      <AdminHeader title="Stok hareketleri" sp={sp} />
      <p className="small" style={{ marginTop: 8 }}><Link className="mini" href="/admin/urunler">← Ürünler ve stok</Link></p>

      <Panel title={`Kritik ve tükenen stok (${low.length})`}>
        <Table head={["Ürün", "SKU", "Satılabilir", "Eşik", ""]} rows={low.map((v) => [
          <span key="n">{v.name}{v.variant !== "Standart" ? ` · ${v.variant}` : ""}</span>, v.sku,
          <Pill key="a" tone="bad">{v.stock - v.reserved <= 0 ? "Tükendi" : v.stock - v.reserved}</Pill>, v.lowStockAt,
          <Link key="l" className="mini" href={`/admin/urunler/${v.productId}#varyantlar`}>Ürüne git</Link>,
        ])} empty="Kritik seviyede ürün yok." />
      </Panel>

      <Panel title="Toplu stok girişi / sayım">
        <form className="vform" action={bulkStock}>
          <input type="hidden" name="_back" value="/admin/urunler/stok" />
          <div className="row2">
            <label>İşlem<select name="mode" defaultValue="ekle"><option value="ekle">Ekle / düş (tedarik girişi, fire: +10, -2)</option><option value="say">Sayım (yazılan adet yeni stok olur)</option></select></label>
            <label>Açıklama<input name="reason" placeholder="ör. Aralık tedariki, yıl sonu sayımı" maxLength={200} /></label>
          </div>
          <label>Her satıra bir ürün: SKU ve adet<textarea name="lines" required rows={6} placeholder={"LV-001 12\nLV-002 -1\nLV-003;5"} style={{ fontFamily: "monospace" }} /></label>
          <button className="btn">Stokları güncelle</button>
          <p className="hint">Excel&apos;den iki sütunu (SKU, adet) kopyalayıp yapıştırabilirsiniz. Bilinmeyen SKU veya rezerve edilen miktarın altına inen satır olursa hiçbir değişiklik yapılmaz.</p>
        </form>
      </Panel>

      <Panel title="Hareket geçmişi">
        <form className="lv-ordtools lv-prodtools" method="get">
          <input name="q" defaultValue={q} placeholder="SKU veya ürün adı" aria-label="Ara" />
          <select name="tur" defaultValue={sp.tur ?? ""} aria-label="Hareket türü"><option value="">Tüm türler (rezervasyon hariç)</option>{Object.entries(MOVEMENT_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <select name="gun" defaultValue={String(days)} aria-label="Dönem">{DAYS.map((d) => <option key={d} value={d}>Son {d} gün</option>)}</select>
          <button className="mini primary">Uygula</button>
        </form>
        <Table head={["Tarih", "Ürün", "SKU", "Tür", "Miktar", "Açıklama", "Kim"]} rows={list.map((m) => [
          m.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }),
          <Link key="p" href={`/admin/urunler/${m.variant.product.id}`}>{m.variant.product.name}{m.variant.name !== "Standart" ? ` · ${m.variant.name}` : ""}</Link>,
          m.variant.sku, MOVEMENT_LABELS[m.type] ?? m.type,
          <strong key="q" className={m.quantity < 0 ? "lv-late" : undefined}>{m.quantity > 0 ? `+${m.quantity}` : m.quantity}</strong>,
          m.orderId ? <Link key="o" href={`/admin/siparisler/${m.orderId}`}>{orders.find((o) => o.id === m.orderId)?.number ?? "Sipariş"}</Link> : m.reason ?? "",
          staff.find((s) => s.id === m.staffId)?.name ?? (m.orderId ? "Sistem" : "—"),
        ])} empty="Bu dönemde hareket yok." />
        <Pager base="/admin/urunler/stok" page={page} pages={Math.ceil(total / PER)} params={params} />
      </Panel>
    </>
  );
}
