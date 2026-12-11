import Link from "next/link";
import { db } from "@/lib/db";
import { orderWhere } from "@/lib/admin/queries";
import { requireStaffPage } from "@/lib/admin-auth";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS, PAYMENT_LABELS } from "@/lib/commerce/state";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, Table, type SP } from "@/components/admin/ui";

const PER = 25;


export default async function Orders({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("orders");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const where = orderWhere(sp);
  const [total, list] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({ where, orderBy: { placedAt: "desc" }, skip: (page - 1) * PER, take: PER, include: { customer: true, payments: { orderBy: { createdAt: "desc" }, take: 1 } } }),
  ]);
  const qs = new URLSearchParams(Object.entries(sp).filter(([k, v]) => v && ["q", "durum", "test"].includes(k)) as [string, string][]).toString();
  return (
    <>
      <AdminHeader title="Siparişler" sp={sp} />
      <Panel title="Sipariş yönetimi" actions={<a className="mini" href={`/admin/export/siparisler?${qs}`}>CSV dışa aktar</a>}>
        <form className="toolsrow" method="get">
          <input name="q" defaultValue={sp.q} placeholder="Sipariş / müşteri ara" />
          <div className="btnrow">
            <select name="durum" defaultValue={sp.durum ?? ""}><option value="">Tümü</option>{Object.entries(ORDER_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <select name="test" defaultValue={sp.test ?? ""}><option value="">Gerçek + test</option><option value="0">Yalnızca gerçek</option><option value="1">Yalnızca test</option></select>
            <button className="mini primary">Filtrele</button>
          </div>
        </form>
        <Table head={["Sipariş", "Müşteri", "Tutar", "Ödeme", "Durum", "İşlem"]} rows={list.map((o) => [
          <><strong>{o.number}</strong>{o.isTest ? <> <Pill>TEST</Pill></> : null}<br /><small>{o.placedAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</small></>,
          <>{o.customer.name}<br /><small>{o.customer.email}</small></>,
          formatTRY(o.totalKurus),
          o.payments[0] ? `${PAYMENT_LABELS[o.payments[0].status]} · ${o.payments[0].provider}` : "—",
          <Pill key="s" tone={o.status === "DELIVERED" ? "ok" : ["CANCELLED", "PAYMENT_FAILED"].includes(o.status) ? "bad" : undefined}>{ORDER_LABELS[o.status]}</Pill>,
          <Link key="l" className="mini" href={`/admin/siparisler/${o.id}`}>İncele</Link>,
        ])} />
        <Pager base="/admin/siparisler" page={page} pages={Math.ceil(total / PER)} params={{ q: sp.q, durum: sp.durum, test: sp.test }} />
        <p className="small muted">İptal edilen siparişlerin stokları geri eklenir. Kargoya geçişte takip bilgisi gerekir.</p>
      </Panel>
    </>
  );
}
