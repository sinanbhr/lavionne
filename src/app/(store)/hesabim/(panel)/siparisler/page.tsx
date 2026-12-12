import Link from "next/link";
import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/session";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS } from "@/lib/commerce/state";

export const metadata = { title: "Siparişlerim" };

const TONE: Record<string, string> = { DELIVERED: "ok", SHIPPED: "info", PREPARING: "info", PAID: "info", CANCELLED: "bad", PAYMENT_FAILED: "bad", REFUNDED: "bad" };

export default async function OrdersPage() {
  const c = await requireCustomer();
  const orders = await db.order.findMany({
    where: { customerId: c.id }, orderBy: { placedAt: "desc" },
    include: { invoices: true, items: { select: { id: true, productName: true, imageUrl: true, quantity: true, review: { select: { id: true } } } } },
  });
  return (
    <>
      <h1 style={{ marginTop: 0 }}>Siparişlerim.</h1>
      {orders.length ? (
        <ul className="lv-orders">
          {orders.map((o) => {
            const href = `/hesabim/siparisler/${o.number}`;
            const count = o.items.reduce((n, i) => n + i.quantity, 0);
            const toReview = ["DELIVERED", "PARTIALLY_REFUNDED"].includes(o.status) ? o.items.filter((i) => !i.review).length : 0;
            const inv = o.invoices.find((i) => i.kind !== "IADE" && i.status === "ISSUED") ? (o.invoices.some((i) => i.isLegal) ? "Fatura hazır" : "Test belgesi") : "Fatura bekleniyor";
            return (
              <li key={o.id} className="lv-order-card">
                <Link href={href} className="lv-order-main" aria-label={`${o.number} sipariş detayını aç`}>
                  <span className="lv-order-thumbs">
                    {o.items.slice(0, 3).map((i) => i.imageUrl ? <img key={i.id} src={i.imageUrl} alt="" /> : <span key={i.id} className="ph" />)}
                    {o.items.length > 3 ? <span className="more">+{o.items.length - 3}</span> : null}
                  </span>
                  <span className="lv-order-info">
                    <strong>{o.number}{o.isTest ? <> <span className="lv-badge-test">TEST</span></> : null}</strong>
                    <span className="muted">{o.placedAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric" })} · {count} ürün · {formatTRY(o.totalKurus)}</span>
                    <span className="lv-order-items">{o.items.map((i) => i.productName).join(", ")}</span>
                  </span>
                  <span className="lv-order-state">
                    <span className={`pill ${TONE[o.status] ?? ""}`}>{ORDER_LABELS[o.status]}</span>
                    <span className="muted small">{inv}</span>
                  </span>
                  <span className="lv-order-go">Detayı gör <span aria-hidden>→</span></span>
                </Link>
                {toReview ? <Link className="lv-order-review" href={`${href}?degerlendir=1#urunler`}>★ Değerlendir ({toReview} ürün)</Link> : null}
              </li>
            );
          })}
        </ul>
      ) : <p className="muted">Henüz siparişiniz yok. <Link href="/urunler">Mağazaya göz atın →</Link></p>}
    </>
  );
}
