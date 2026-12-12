import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { dashboard } from "@/lib/services/analytics";
import { PRESETS, resolveRange } from "@/lib/services/date-range";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS } from "@/lib/commerce/state";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Stat, Table, type SP } from "@/components/admin/ui";

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("dashboard");
  const sp = await searchParams;
  const r = resolveRange(sp);
  const includeTest = sp.test === "1";
  const t = includeTest ? "&test=1" : "";
  const keep = r.key === "ozel" ? `bas=${r.bas}&bit=${r.bit}` : `donem=${r.key}`;
  const [m, recent] = await Promise.all([
    dashboard(r.from, r.to, includeTest),
    db.order.findMany({ orderBy: { placedAt: "desc" }, take: 6, include: { customer: true } }),
  ]);
  const max = Math.max(1, ...m.daily.map((d) => d.total));
  return (
    <>
      <AdminHeader title="Genel bakış" sp={sp} desc="Gerçek sipariş verisi · Europe/Istanbul" />
      <div className="filterbar lv-range" style={{ marginTop: 16 }}>
        {PRESETS.map(([k, l]) => <Link key={k} className={`mini${k === r.key ? " primary" : ""}`} href={`/admin?donem=${k}${t}`}>{l}</Link>)}
      </div>
      <form className="filterbar lv-range" method="get" action="/admin" style={{ marginTop: 10, alignItems: "center" }}>
        <label className="small">Başlangıç <input type="date" name="bas" defaultValue={r.bas} max={r.bit} required /></label>
        <label className="small">Bitiş <input type="date" name="bit" defaultValue={r.bit} required /></label>
        {includeTest ? <input type="hidden" name="test" value="1" /> : null}
        <button className={`mini${r.key === "ozel" ? " primary" : ""}`}>Uygula</button>
        <Link className="mini" href={`/admin?${keep}${includeTest ? "" : "&test=1"}`}>{includeTest ? "Test siparişlerini hariç tut" : "Test siparişlerini dahil et"}</Link>
      </form>
      <p className="muted" style={{ marginTop: 10 }}>Gösterilen dönem: <strong>{r.label}</strong>{includeTest ? " · test siparişleri dahil" : " · test siparişleri hariç"}</p>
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
        ) : <div className="empty">Bu dönemde ödenmiş sipariş yok.{includeTest ? "" : " Test siparişlerini görmek için \"Test siparişlerini dahil et\"e basın."}</div>}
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
