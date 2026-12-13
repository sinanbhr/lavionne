import Link from "next/link";
import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/session";
import { RETURN_STATUS_LABEL, RETURN_REASONS } from "@/lib/services/returns";

export const metadata = { title: "İade ve değişimlerim" };

export default async function MyReturns() {
  const c = await requireCustomer();
  const list = await db.returnRequest.findMany({ where: { customerId: c.id }, include: { order: { select: { number: true } } }, orderBy: { requestedAt: "desc" }, take: 100 });
  return (
    <>
      <h1 style={{ marginTop: 0 }}>İade ve değişimlerim</h1>
      {list.length ? (
        <div className="lv-ret-list">
          {list.map((r) => (
            <Link key={r.id} href={`/hesabim/iadeler/${r.number}`} className="lv-card lv-ret-row">
              <div><strong>{r.number}</strong><span className="small muted"> · Sipariş {r.order.number} · {r.requestedAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}</span>
                <p className="small" style={{ margin: "4px 0 0" }}>{r.type === "EXCHANGE" ? "Değişim" : "İade"} · {RETURN_REASONS[r.reason as keyof typeof RETURN_REASONS]?.label ?? r.reason}</p></div>
              <span className="pill">{RETURN_STATUS_LABEL[r.status]}</span>
            </Link>
          ))}
        </div>
      ) : (
        <div className="lv-card"><p>Henüz bir iade veya değişim talebiniz yok.</p><p className="small muted">Teslim edilen bir siparişin detayından talep oluşturabilirsiniz.</p><Link className="btn light" href="/hesabim/siparisler">Siparişlerime git</Link></div>
      )}
    </>
  );
}
