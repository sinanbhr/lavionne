import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/session";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS, PAYMENT_LABELS, SHIPMENT_LABELS } from "@/lib/commerce/state";
import { ApiButton, ApiForm } from "@/components/store/ApiForm";
import { carrierName } from "@/lib/labels-shared";
import { eligibility, RETURN_STATUS_LABEL } from "@/lib/services/returns";

export const metadata = { title: "Sipariş detayı" };

export default async function OrderDetail({ params, searchParams }: { params: Promise<{ no: string }>; searchParams: Promise<{ degerlendir?: string }> }) {
  const c = await requireCustomer();
  const { no } = await params;
  const openReview = (await searchParams).degerlendir === "1";
  // Müşteri yalnızca kendi siparişini görebilir (IDOR koruması)
  const o = await db.order.findFirst({
    where: { number: no, customerId: c.id },
    include: { items: { include: { review: true } }, payments: { orderBy: { createdAt: "desc" } }, shipments: { include: { events: { orderBy: { occurredAt: "desc" } } } }, invoices: true, events: { orderBy: { createdAt: "desc" } }, refunds: true },
  });
  if (!o) notFound();
  const addr = o.shippingAddress as { fullName: string; phone: string; city: string; district: string; line: string };
  const billing = o.billing as { type: string; fullName?: string; companyName?: string; taxOffice?: string; vkn?: string };
  const canReview = o.status === "DELIVERED" || o.status === "PARTIALLY_REFUNDED";
  const toReview = canReview ? o.items.filter((i) => !i.review).length : 0;
  const [el, rets] = await Promise.all([eligibility(o.id), db.returnRequest.findMany({ where: { orderId: o.id }, orderBy: { requestedAt: "desc" } })]);
  return (
    <>
      <h1 style={{ marginTop: 0 }}>{o.number}</h1>
      <p><span className="pill">{ORDER_LABELS[o.status]}</span> {o.isTest ? <span className="lv-badge-test">TEST SİPARİŞİ — gerçek tahsilat yapılmadı</span> : null}</p>
      {o.status === "PAYMENT_FAILED" || o.status === "PENDING_PAYMENT" ? <p style={{ marginTop: 12 }}><ApiButton action={`/api/checkout/retry`} body={{ number: o.number }} label="Ödemeyi tekrar dene" className="btn" /></p> : null}
      {toReview ? (
        <div className="lv-card lv-review-cta" style={{ marginTop: 18 }}>
          <div><strong>Siparişiniz teslim edildi.</strong><p className="small muted" style={{ margin: "4px 0 0" }}>Ürünleri nasıl buldunuz? Puanınız ve yorumunuz, onaylandıktan sonra ürün sayfasında yayınlanır.</p></div>
          <a className="btn" href="?degerlendir=1#urunler">Değerlendir ({toReview} ürün)</a>
        </div>
      ) : null}
      <section className="lv-card" id="urunler" style={{ marginTop: 18 }}>
        <h2>Ürünler</h2>
        {o.items.map((it) => (
          <div className="lineitem" key={it.id}>
            {it.imageUrl ? <img src={it.imageUrl} alt={it.productName} /> : <span />}
            <div>
              <h3>{it.productName}</h3>
              <p className="small muted">{it.variantName !== "Standart" ? `${it.variantName} · ` : ""}{it.sku} · {it.quantity} adet{it.refundedQty ? ` · ${it.refundedQty} iade` : ""}</p>
              <p>{formatTRY(it.lineTotalKurus)}</p>
              {canReview && !it.review ? (
                <details className="lv-review-form" open={openReview}><summary>★ Değerlendir</summary>
                  <ApiForm action="/api/reviews" extra={{ orderItemId: it.id }} success="Değerlendirmeniz alındı; onay sonrası yayınlanacak.">
                    <span className="small muted">Puanınız</span>
                    <fieldset className="lv-stars" aria-label="Puanınız">
                      {[5, 4, 3, 2, 1].map((n) => <span key={n}><input type="radio" id={`r-${it.id}-${n}`} name="rating" value={n} defaultChecked={n === 5} required /><label htmlFor={`r-${it.id}-${n}`} title={`${n} yıldız`} aria-label={`${n} yıldız`}>★</label></span>)}
                    </fieldset>
                    <label>Başlık (isteğe bağlı)<input name="title" maxLength={80} /></label>
                    <label>Yorumunuz<textarea name="body" required minLength={10} maxLength={2000} /></label>
                    <button className="btn">Gönder</button>
                  </ApiForm>
                </details>
              ) : it.review ? <p className="small muted">Değerlendirmeniz: {it.review.status === "PUBLISHED" ? "yayında" : it.review.status === "PENDING" ? "onay bekliyor" : `yayınlanmadı${it.review.rejectReason ? ` (${it.review.rejectReason})` : ""}`}</p> : null}
            </div>
          </div>
        ))}
        <div className="kv" style={{ marginTop: 14 }}>
          <span className="muted">Ara toplam</span><span>{formatTRY(o.subtotalKurus)}</span>
          {o.discountKurus ? <><span className="muted">İndirim</span><span>−{formatTRY(o.discountKurus)}{o.couponCode ? ` (${o.couponCode})` : ""}</span></> : null}
          {o.loyaltyKurus ? <><span className="muted">Dünya puanı</span><span>−{formatTRY(o.loyaltyKurus)}</span></> : null}
          <span className="muted">Kargo</span><span>{o.shippingKurus ? formatTRY(o.shippingKurus) : "Ücretsiz"}</span>
          <span className="muted">KDV (dahil)</span><span>{formatTRY(o.taxKurus)}</span>
          <strong>Toplam</strong><strong>{formatTRY(o.totalKurus)}</strong>
        </div>
      </section>
      {el.canRequest || rets.length ? (
        <section className="lv-card lv-ret-card" id="iade">
          <h2>İade ve değişim</h2>
          {rets.map((r) => (
            <p key={r.id} className="small"><Link href={`/hesabim/iadeler/${r.number}`}><strong>{r.number}</strong></Link> · {r.type === "EXCHANGE" ? "Değişim" : "İade"} · <span className="pill">{RETURN_STATUS_LABEL[r.status]}</span></p>
          ))}
          {el.canRequest ? (
            <>
              <p className="small muted">{el.withinWindow && el.deadline ? `${el.deadline.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long" })} tarihine kadar koşulsuz iade veya değişim talep edebilirsiniz.` : "Koşulsuz iade süresi doldu; kusurlu veya hasarlı ürünler için talep oluşturabilirsiniz."}</p>
              <Link className="btn light" href={`/hesabim/siparisler/${o.number}/iade`}>İade veya değişim talebi oluştur</Link>
            </>
          ) : null}
        </section>
      ) : null}
      <section className="lv-card">
        <h2>Teslimat ve kargo</h2>
        <p className="small">{addr.fullName} · {addr.phone}<br />{addr.line}, {addr.district}/{addr.city}</p>
        {o.shipments.length ? o.shipments.map((s) => (
          <div key={s.id} style={{ marginTop: 12 }}>
            <p><strong>{carrierName(s.carrier)}</strong> {s.trackingNo ? `· ${s.trackingNo}` : ""} · {SHIPMENT_LABELS[s.status]} {s.trackingUrl ? <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer">Takip ↗︎</a> : null}</p>
            {s.mode === "manual" ? <p className="small muted">Kargo durumu ekibimiz tarafından manuel güncellenmektedir.</p> : null}
            <ul className="small">{s.events.map((e) => <li key={e.id}>{e.occurredAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })} — {SHIPMENT_LABELS[e.status as keyof typeof SHIPMENT_LABELS] ?? e.message ?? e.status}{e.message && SHIPMENT_LABELS[e.status as keyof typeof SHIPMENT_LABELS] && e.message !== "Kargoya verildi" && e.message !== SHIPMENT_LABELS[e.status as keyof typeof SHIPMENT_LABELS] ? ` · ${e.message}` : ""}{e.location ? ` (${e.location})` : ""}</li>)}</ul>
          </div>
        )) : <p className="small muted">Kargo bilgisi siparişiniz hazırlandığında burada görünecek.</p>}
      </section>
      <section className="lv-card">
        <h2>Ödeme ve fatura</h2>
        <p className="small">Fatura tipi: {billing.type === "CORPORATE" ? `Kurumsal — ${billing.companyName} (${billing.taxOffice})` : `Bireysel — ${billing.fullName}`}</p>
        {o.payments[0] ? <p className="small">Ödeme: {PAYMENT_LABELS[o.payments[0].status]} ({o.payments[0].mode === "live" ? o.payments[0].provider : `${o.payments[0].provider} / test`})</p> : null}
        {o.invoices.length ? (
          <ul className="small">{o.invoices.filter((i) => i.status !== "CANCELLED" && i.status !== "FAILED").map((i) => (
            <li key={i.id}>{i.kind === "IADE" ? "İade belgesi" : i.kind === "E_FATURA" ? "e-Fatura" : "e-Arşiv fatura"} · {i.status === "ISSUED" ? i.number : "hazırlanıyor"}{i.status === "ISSUED" ? <> · {i.isLegal ? (i.pdfUrl ? <a href={i.pdfUrl} target="_blank" rel="noopener noreferrer">PDF ↗︎</a> : "Düzenlendi") : <strong>TEST — yasal belge değildir</strong>}</> : null}</li>
          ))}</ul>
        ) : <p className="small muted">Faturanız ödeme onayından sonra düzenlenir.</p>}
        {o.refunds.length ? <p className="small">İadeler: {o.refunds.map((r) => `${formatTRY(r.amountKurus)} (${r.status === "COMPLETED" ? "tamamlandı" : r.status === "REJECTED" ? "reddedildi" : "işleniyor"})`).join(", ")}</p> : null}
      </section>
      {["PENDING_PAYMENT", "PAYMENT_FAILED", "PAID"].includes(o.status) ? (
        <p><ApiButton action="/api/account/orders/cancel" body={{ number: o.number }} label="Siparişi iptal et" confirm="Sipariş iptal edilsin mi? Ödeme yapıldıysa iade başlatılır." /></p>
      ) : null}
      <p className="small" style={{ marginTop: 12 }}><Link href="/hesabim/siparisler">← Tüm siparişler</Link> · <Link href="/sayfa/teslimat-ve-iade">Teslimat ve iade koşulları</Link></p>
    </>
  );
}
