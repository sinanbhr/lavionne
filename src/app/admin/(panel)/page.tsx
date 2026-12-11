import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { dashboard } from "@/lib/services/analytics";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS } from "@/lib/commerce/state";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Stat, Table, type SP } from "@/components/admin/ui";

const PERIODS = [7, 30, 90, 365];

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("dashboard");
  const sp = await searchParams;
  const days = PERIODS.includes(Number(sp.donem)) ? Number(sp.donem) : 30;
  const includeTest = sp.test === "1";
  const [m, recent] = await Promise.all([
    dashboard(days, includeTest),
    db.order.findMany({ orderBy: { placedAt: "desc" }, take: 6, include: { customer: true } }),
  ]);
  const max = Math.max(1, ...m.daily.map((d) => d.total));
  return (
    <>
      <AdminHeader title="Genel bakış" sp={sp} desc="Gerçek sipariş verisi · Europe/Istanbul" />
      <div className="filterbar" style={{ marginTop: 16 }}>
        {PERIODS.map((p) => <Link key={p} className={`mini${p === days ? " primary" : ""}`} href={`/admin?donem=${p}${includeTest ? "&test=1" : ""}`}>Son {p} gün</Link>)}
        <Link className="mini" href={`/admin?donem=${days}${includeTest ? "" : "&test=1"}`}>{includeTest ? "Test siparişlerini hariç tut" : "Test siparişlerini dahil et"}</Link>
      </div>
      <div className="stats">
        <Stat label="Brüt satış" value={formatTRY(m.gross)} />
        <Stat label="İade" value={formatTRY(m.refunded)} />
        <Stat label="Net satış" value={formatTRY(m.net)} />
        <Stat label="Ortalama sepet" value={formatTRY(m.avgBasket)} />
        <Stat label="Ödenen sipariş" value={m.count} />
        <Stat label="İptal (ödeme sonrası)" value={m.cancelled} />
        <Stat label="Kargoya hazırlanacak" value={m.pendingShip} />
        <Stat label="Brüt kâr (KDV hariç)" value={m.hasCostData ? formatTRY(m.grossProfit) : "Maliyet girilmedi"} />
      </div>
      <Panel title="Günlük satış">
        {m.daily.length ? (
          <div className="chartbars" role="img" aria-label="Günlük satış grafiği">
            {m.daily.map((d) => <i key={d.day.toISOString()} title={`${d.day.toLocaleDateString("tr-TR")} · ${formatTRY(d.total)}`} style={{ height: `${Math.max(4, (d.total / max) * 100)}%` }} />)}
          </div>
        ) : <div className="empty">Bu dönemde ödenmiş sipariş yok.</div>}
      </Panel>
      <Panel title="Hızlı işlemler">
        <div className="quickgrid">
          <Link className="mini" href="/admin/urunler/yeni">+ Yeni ürün</Link>
          <Link className="mini" href="/admin/kategoriler?yeni=1">+ Yeni kategori</Link>
          <Link className="mini" href="/admin/siparisler?durum=PAID">Sipariş kuyruğu</Link>
          <Link className="mini" href="/admin/vitrin">Vitrini düzenle</Link>
          <Link className="mini" href="/admin/yorumlar">Yorum moderasyonu</Link>
          <Link className="mini" href="/" target="_blank">Mağazayı aç</Link>
        </div>
      </Panel>
      <Panel title="Son siparişler" actions={<Link className="mini" href="/admin/siparisler">Tümü</Link>}>
        <Table head={["Sipariş", "Müşteri", "Tutar", "Durum", "İşlem"]} rows={recent.map((o) => [
          <span key="n"><strong>{o.number}</strong>{o.isTest ? <> <Pill>TEST</Pill></> : null}<br /><small>{o.placedAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</small></span>,
          <span key="c">{o.customer.name}<br /><small>{o.customer.email}</small></span>,
          formatTRY(o.totalKurus),
          <Pill key="s" tone={o.status === "DELIVERED" ? "ok" : o.status === "CANCELLED" || o.status === "PAYMENT_FAILED" ? "bad" : undefined}>{ORDER_LABELS[o.status]}</Pill>,
          <Link key="l" className="mini" href={`/admin/siparisler/${o.id}`}>İncele</Link>,
        ])} />
      </Panel>
      <Panel title="Stok uyarıları">
        {m.lowStock.length ? <Table head={["Ürün", "SKU", "Satılabilir"]} rows={m.lowStock.map((s) => [s.name, s.sku, <Pill key="a" tone={s.available <= 0 ? "bad" : undefined}>{s.available}</Pill>])} /> : <p className="muted">Kritik stokta ürün yok.</p>}
      </Panel>
    </>
  );
}
