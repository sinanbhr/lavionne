import Link from "next/link";
import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/session";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS } from "@/lib/commerce/state";

export const metadata = { title: "Siparişlerim" };

export default async function OrdersPage() {
  const c = await requireCustomer();
  const orders = await db.order.findMany({ where: { customerId: c.id }, orderBy: { placedAt: "desc" }, include: { invoices: true } });
  return (
    <>
      <h1 style={{ marginTop: 0 }}>Siparişlerim.</h1>
      {orders.length ? (
        <div className="tablewrap"><table className="lv-table">
          <thead><tr><th>Sipariş</th><th>Tarih</th><th>Tutar</th><th>Durum</th><th>Fatura</th></tr></thead>
          <tbody>{orders.map((o) => (
            <tr key={o.id}>
              <td><Link href={`/hesabim/siparisler/${o.number}`}>{o.number}</Link>{o.isTest ? <> <span className="lv-badge-test">TEST</span></> : null}</td>
              <td>{o.placedAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}</td>
              <td>{formatTRY(o.totalKurus)}</td>
              <td><span className="pill">{ORDER_LABELS[o.status]}</span></td>
              <td>{o.invoices.find((i) => i.kind !== "IADE" && i.status === "ISSUED") ? (o.invoices.some((i) => i.isLegal) ? "Hazır" : "Test belgesi") : "Bekliyor"}</td>
            </tr>
          ))}</tbody>
        </table></div>
      ) : <p className="muted">Henüz siparişiniz yok.</p>}
    </>
  );
}
