import { effectiveInvoiceProvider } from "@/lib/services/invoices";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { resolveRange } from "@/lib/services/date-range";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { getSetting } from "@/lib/settings";
import { formatTRY } from "@/lib/money";
import { dashboard } from "@/lib/services/analytics";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, Stat, Table, type SP } from "@/components/admin/ui";
import { retryInvoice } from "../siparisler/actions";
import { saveInvoiceSettings } from "./actions";

const PER = 30;
const L: Record<string, string> = { PENDING_MANUAL: "Yüklenmeli", QUEUED: "Kuyrukta", ISSUED: "Kesildi", FAILED: "Hata", CANCELLED: "İptal" };

export default async function Finance({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("finance");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const where: Prisma.InvoiceWhereInput = sp.durum && L[sp.durum] ? { status: sp.durum } : {};
  const [inv, tax, m30, total, list, refunds, provider, pending] = await Promise.all([
    getSetting("invoice"), getSetting("tax"), (() => { const r = resolveRange({ donem: "30" }); return dashboard(r.from, r.to, sp.test === "1"); })(),
    db.invoice.count({ where }),
    db.invoice.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER, take: PER, include: { order: true } }),
    db.refund.findMany({ orderBy: { createdAt: "desc" }, take: 15, include: { order: true } }),
    effectiveInvoiceProvider(), db.invoice.count({ where: { status: "PENDING_MANUAL" } }),
  ]);
  return (
    <>
      <AdminHeader title="Finans ve fatura" sp={sp} />
      {provider === "manual" ? (
        <div className={`admin-flash ${pending ? "err" : "ok"}`} role="note">Fatura modu: <strong>Manuel</strong>. Faturayı muhasebe programınızdan veya GİB e-Arşiv portalından kesip sipariş ekranında PDF olarak yükleyin; müşteriye e-postayla gider. {pending ? <><strong>{pending}</strong> fatura yüklenmeyi bekliyor · <a href="/admin/finans?durum=PENDING_MANUAL">Listele</a></> : "Bekleyen fatura yok."}</div>
      ) : <div className="admin-flash err" role="note">Fatura sağlayıcısı: <strong>TEST (mock)</strong>. Bu belgeler yasal e-Arşiv/e-Fatura DEĞİLDİR. Canlı ortamda sistem otomatik olarak manuel moda geçer.</div>}
      <div className="stats">
        <Stat label="Son 30 gün brüt satış" value={formatTRY(m30.gross)} />
        <Stat label="İade" value={formatTRY(m30.refunded)} />
        <Stat label="Net satış" value={formatTRY(m30.net)} />
        <Stat label="Brüt kâr (maliyet girilmiş ürünler)" value={formatTRY(m30.grossProfit)} />
      </div>
      <p className="small muted">{sp.test === "1" ? <Link href="/admin/finans">Test siparişlerini hariç tut</Link> : <Link href="/admin/finans?test=1">Test siparişlerini dahil et</Link>} · Demo kayıtlar her zaman hariçtir.</p>
      <Panel title="Faturalar" actions={<>{Object.entries(L).map(([k, v]) => <a key={k} className="mini" href={`/admin/finans?durum=${k}`}>{v}</a>)}</>}>
        <Table head={["Tarih", "Sipariş", "Tür", "No", "Tutar", "Mod", "Durum", ""]} rows={list.map((i) => [
          i.createdAt.toLocaleString("tr-TR"), <Link key="o" href={`/admin/siparisler/${i.orderId}`}>{i.order.number}</Link>, i.kind, i.number ?? "—", formatTRY(i.totalKurus),
          <Pill key="m" tone={i.isLegal ? "ok" : i.mode === "mock" ? "bad" : undefined}>{i.isLegal ? "Yasal" : i.mode === "mock" ? "TEST" : "Manuel"}</Pill>, <span key="s"><Pill tone={i.status === "ISSUED" ? "ok" : i.status === "FAILED" ? "bad" : undefined}>{L[i.status] ?? i.status}</Pill>{i.error ? <><br /><small>{i.error}</small></> : null}</span>,
          i.status === "PENDING_MANUAL" ? <Link key="u" className="mini primary" href={`/admin/siparisler/${i.orderId}`}>Yükle</Link> : i.status === "FAILED" && i.kind !== "IADE" ? <form key="r" action={retryInvoice}><input type="hidden" name="_back" value="/admin/finans" /><input type="hidden" name="orderId" value={i.orderId} /><button className="mini">Yeniden dene</button></form> : null,
        ])} empty="Henüz fatura yok." />
        <Pager base="/admin/finans" page={page} pages={Math.ceil(total / PER)} params={{ durum: sp.durum }} />
      </Panel>
      <Panel title="Son iadeler">
        <Table head={["Tarih", "Sipariş", "Tutar", "Durum", "Gerekçe"]} rows={refunds.map((r) => [r.createdAt.toLocaleString("tr-TR"), r.order.number, formatTRY(r.amountKurus), r.status, r.reason ?? ""])} empty="İade yok." />
      </Panel>
      <Panel title="Fatura ayarları">
        <form className="vform" action={saveInvoiceSettings}>
          <input type="hidden" name="_back" value="/admin/finans" />
          <label>Fatura modu<select name="provider" defaultValue={provider}><option value="manual">Manuel (PDF yükleme)</option>{process.env.APP_ENV !== "production" ? <option value="mock">Test (mock)</option> : null}</select></label>
          <label>Fatura ne zaman kesilsin<select name="issueOn" defaultValue={inv.issueOn}><option value="PAID">Ödeme onaylanınca</option><option value="SHIPPED">Kargoya verilince</option></select></label>
          <label className="check"><input type="checkbox" name="approvedByAccountant" defaultChecked={tax.approvedByAccountant} /> KDV oranları ve fatura kurgusu mali müşavir tarafından onaylandı</label>
          <p className="hint">Manuel modda “ne zaman” ayarı, fatura kaydının siparişe ne zaman “yüklenmeli” olarak düşeceğini belirler. Entegratör seçildiğinde API bilgileri Yetkiler ve ayarlar → Entegrasyon bilgileri ekranından girilecek.</p>
          <button className="mini primary">Kaydet</button>
        </form>
      </Panel>
    </>
  );
}
