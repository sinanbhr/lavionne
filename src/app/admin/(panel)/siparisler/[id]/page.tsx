import { carrierName } from "@/lib/labels-shared";
import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS, ORDER_TRANSITIONS, PAYMENT_LABELS, SHIPMENT_LABELS, SHIPMENT_TRANSITIONS } from "@/lib/commerce/state";
import { CARRIER_TRACKING_URLS } from "@/lib/integrations/shipping";
import { waiting } from "@/lib/services/order-queue";
import { can } from "@/lib/rbac";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { REFUND_STATUS } from "@/lib/labels-shared";
import { RETURN_STATUS_LABEL } from "@/lib/services/returns";
import { uploadInvoice } from "../actions";
import { addNote, addShipment, addShipmentEvent, cancel, prepare, refund, resendReviewInvite, retryInvoice, setStatus } from "../actions";

const tr = (d: Date) => d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const nowMs = () => Date.now();
const STEPS = [["PAID", "Ödeme onaylandı"], ["PREPARING", "Hazırlanıyor"], ["SHIPPED", "Kargoya verildi"], ["DELIVERED", "Teslim edildi"]] as const;
const RANK: Record<string, number> = { PENDING_PAYMENT: 0, PAYMENT_FAILED: 0, PAID: 1, PREPARING: 2, SHIPPED: 3, DELIVERED: 5, PARTIALLY_REFUNDED: 4, REFUNDED: 4, CANCELLED: 0 };
const INV_STATUS: Record<string, string> = { QUEUED: "Kuyrukta", ISSUED: "Kesildi", FAILED: "Hata", CANCELLED: "İptal", PENDING_MANUAL: "Yüklenmeyi bekliyor" };
const EVENT_KIND: Record<string, string> = { status: "Durum", payment: "Ödeme", shipment: "Kargo", invoice: "Fatura", note: "Not" };

export default async function OrderDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const ctx = await requireStaffPage("orders");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const o = await db.order.findUnique({
    where: { id },
    include: { customer: true, items: true, payments: { orderBy: { createdAt: "desc" } }, shipments: { orderBy: { createdAt: "desc" }, include: { events: { orderBy: { occurredAt: "desc" } } } }, invoices: true, refunds: true, returns: { orderBy: { requestedAt: "desc" } }, events: { orderBy: { createdAt: "desc" } }, reservations: { where: { status: "ACTIVE" }, orderBy: { expiresAt: "asc" }, take: 1 } },
  });
  if (!o) notFound();
  const [customerOrders, staffNames] = await Promise.all([
    db.order.count({ where: { customerId: o.customerId, paidAt: { not: null } } }),
    db.staffUser.findMany({ where: { id: { in: o.events.map((e) => e.actor?.replace(/^staff:/, "") ?? "").filter(Boolean) } }, select: { id: true, name: true } }),
  ]);
  const actorName = (a: string | null) => { if (!a) return ""; const s = staffNames.find((x) => x.id === a.replace(/^staff:/, "") || x.id === a); return s ? s.name : ({ customer: "Müşteri", webhook: "Ödeme kuruluşu", system: "Sistem" } as Record<string, string>)[a] ?? a; };
  const back = `/admin/siparisler/${o.id}`;
  const addr = o.shippingAddress as Record<string, string>;
  const billing = o.billing as Record<string, string>;
  const attr = o.attribution as Record<string, string> | null;
  const pay = o.payments.find((p) => ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(p.status)) ?? o.payments[0];
  const outbound = o.shipments.filter((s) => !s.isReturn);
  const lastShip = outbound[0];
  const rank = RANK[o.status] ?? 0;
  const stepTime = (st: string) => (st === "PAID" ? o.paidAt : st === "DELIVERED" ? o.deliveredAt : o.events.find((e) => e.to === st)?.createdAt) ?? null;
  const w = waiting(["PAID", "PREPARING"].includes(o.status) ? o.paidAt : null, nowMs());
  const advanced = ORDER_TRANSITIONS[o.status].filter((s) => !["CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED", "SHIPPED"].includes(s));
  const refundable = ["PAID", "PREPARING", "SHIPPED", "DELIVERED", "PARTIALLY_REFUNDED"].includes(o.status);
  const deliveredOk = lastShip && SHIPMENT_TRANSITIONS[lastShip.status].includes("DELIVERED");

  const invites = ["DELIVERED", "PARTIALLY_REFUNDED"].includes(o.status)
    ? await db.outboundMessage.findMany({ where: { templateKey: "delivered", dedupeKey: { startsWith: `delivered:${o.id}` } }, orderBy: { createdAt: "desc" }, take: 5 })
    : [];
  const inv = invites[0];
  const INVITE_STATE: Record<string, string> = { SENT: "gönderildi", QUEUED: "gönderim sırasında", FAILED: "gönderilemedi", TEST_LOGGED: "gönderilmedi (o sırada e-posta ayarı yoktu, yalnızca kayda alındı)", SKIPPED_NO_PROVIDER: "gönderilmedi (e-posta ayarı yok)" };
  const inviteBox = (
    <div>
      {inv ? (
        <p>Değerlendirme daveti ({inv.to}): <strong className={inv.status === "SENT" ? undefined : "lv-late"}>{INVITE_STATE[inv.status] ?? inv.status}</strong>{inv.sentAt ? ` · ${tr(inv.sentAt)}` : ` · ${tr(inv.createdAt)}`}{inv.status === "FAILED" && inv.error ? <><br /><span className="small muted">{inv.error}</span></> : null}</p>
      ) : <p>Bu sipariş için henüz değerlendirme daveti oluşturulmamış.</p>}
      <form action={resendReviewInvite} className="btnrow"><input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} /><button className="mini">{inv ? "Daveti yeniden gönder" : "Değerlendirme daveti gönder"}</button><a className="mini" href={`/admin/iletisim-onizleme?anahtar=delivered`} target="_blank" rel="noopener">E-postayı önizle ↗︎</a></form>
      <p className="hint">Davet, “Siparişiniz teslim edildi” e-postasıdır; içindeki “Deneyiminizi paylaşın” düğmesi müşteriyi değerlendirme formuna götürür.</p>
    </div>
  );

  const nextStep = (() => {
    switch (o.status) {
      case "PENDING_PAYMENT": return <p>Müşteri ödeme ekranında. Ödeme kuruluşundan onay gelince sipariş otomatik olarak <strong>Yeni</strong> durumuna geçer ve bildirim alırsınız.{o.reservations[0] ? <> Stok rezervasyonu {tr(o.reservations[0].expiresAt)} tarihinde düşer.</> : null}</p>;
      case "PAYMENT_FAILED": return <p>Ödeme başarısız oldu; tahsilat yapılmadı. Müşteri hesabından tekrar deneyebilir. Bir işlem yapmanız gerekmiyor.</p>;
      case "PAID": return (
        <div className="btnrow">
          <form action={prepare}><input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} /><button className="btn">Hazırlamaya al</button></form>
          <a className="mini" href={`/admin/yazdir/etiket?id=${o.id}`} target="_blank" rel="noopener">Kargo etiketi yazdır</a><a className="mini" href={`/admin/yazdir/siparis?id=${o.id}`} target="_blank" rel="noopener">Paketleme fişi yazdır</a>
        </div>
      );
      case "PREPARING": return (
        <form className="vform" action={addShipment}>
          <input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} />
          <div className="row2">
            <label>Kargo firması<select name="carrier">{[...Object.keys(CARRIER_TRACKING_URLS), "diger"].map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
            <label>Takip numarası<input name="trackingNo" required autoComplete="off" /></label>
          </div>
          <div className="btnrow"><button className="btn">Kargoya ver ve müşteriye bildir</button><a className="mini" href={`/admin/yazdir/etiket?id=${o.id}`} target="_blank" rel="noopener">Kargo etiketi yazdır</a><a className="mini" href={`/admin/yazdir/siparis?id=${o.id}`} target="_blank" rel="noopener">Paketleme fişi yazdır</a></div>
          <p className="hint">Müşteriye takip numarasıyla e-posta (ve telefonu varsa SMS) gönderilir.</p>
        </form>
      );
      case "SHIPPED": return (
        <div className="btnrow">
          {lastShip?.trackingUrl ? <a className="mini" href={lastShip.trackingUrl} target="_blank" rel="noopener noreferrer">Kargoyu takip et ↗︎</a> : null}
          {deliveredOk ? <form action={addShipmentEvent}><input type="hidden" name="_back" value={back} /><input type="hidden" name="shipmentId" value={lastShip!.id} /><input type="hidden" name="status" value="DELIVERED" /><button className="btn">Teslim edildi olarak işaretle</button></form> : null}
        </div>
      );
      case "DELIVERED": return <><p>Sipariş tamamlandı.</p>{inviteBox}</>;
      default: return <p>Bu sipariş kapandı ({ORDER_LABELS[o.status]}).</p>;
    }
  })();

  return (
    <>
      <AdminHeader title={`Sipariş ${o.number}`} sp={sp} />
      <div className="btnrow" style={{ marginTop: 10, alignItems: "center" }}>
        <Link className="mini" href="/admin/siparisler">← Siparişler</Link>
        <Pill tone={o.status === "DELIVERED" ? "ok" : ["CANCELLED", "PAYMENT_FAILED", "REFUNDED"].includes(o.status) ? "bad" : undefined}>{ORDER_LABELS[o.status]}</Pill>
        {w.text ? <span className={`small ${w.late ? "lv-late" : "muted"}`}>{w.text} bekliyor</span> : null}
        {o.isTest ? <Pill>TEST — gerçek tahsilat yok</Pill> : null}{o.isDemo ? <Pill>DEMO</Pill> : null}
        <span className="small muted">{tr(o.placedAt)}</span>
        <a className="mini" href={`/admin/yazdir/siparis?id=${o.id}&fiyat=1`} target="_blank" rel="noopener">Yazdır</a>
        <a className="mini" href={`/admin/yazdir/etiket?id=${o.id}`} target="_blank" rel="noopener">Kargo etiketi</a>
      </div>

      <ol className={`lv-steps${["CANCELLED", "PAYMENT_FAILED", "PENDING_PAYMENT"].includes(o.status) ? " off" : ""}`} aria-label="Sipariş adımları">
        {STEPS.map(([st, label], i) => {
          const t = stepTime(st);
          const state = rank > i + 1 ? "done" : rank === i + 1 ? "current" : "";
          return <li key={st} className={state} aria-current={state === "current" ? "step" : undefined}>{label}{t ? <small>{tr(t)}</small> : null}</li>;
        })}
        <li className={o.status === "CANCELLED" || o.status === "REFUNDED" || o.status === "PARTIALLY_REFUNDED" ? "current" : ""}>{o.status === "CANCELLED" ? "İptal edildi" : o.status === "REFUNDED" ? "İade edildi" : o.status === "PARTIALLY_REFUNDED" ? "Kısmi iade" : "İptal / iade yok"}{o.cancelledAt ? <small>{tr(o.cancelledAt)}</small> : null}</li>
      </ol>

      <div className="lv-ordgrid lv-orddetail">
        <div>
          <section className="panel vpanel lv-next" id={o.status === "PREPARING" ? "kargo" : undefined}><div className="phead"><h3>Sıradaki adım</h3></div>{nextStep}</section>

          <Panel title={`Ürünler (${o.items.reduce((s, i) => s + i.quantity, 0)} adet)`}>
            <div className="tablewrap"><table className="vtable lv-itemcards"><thead><tr><th>Ürün</th><th>Adet</th><th>Birim</th><th>Tutar</th></tr></thead><tbody>
              {o.items.map((i) => (
                <tr key={i.id}>
                  <td><div className="tableproduct">{i.imageUrl ? <img src={i.imageUrl} alt="" /> : null}<div><strong>{i.productName}</strong>{i.variantName !== "Standart" ? ` · ${i.variantName}` : ""}<br /><small>{i.sku}{i.refundedQty ? ` · ${i.refundedQty} adet iade` : ""}</small></div></div></td>
                  <td data-label="Adet">{i.quantity}</td><td data-label="Birim">{formatTRY(i.unitPriceKurus)}{i.discountKurus ? <><br /><small>−{formatTRY(i.discountKurus)}</small></> : null}</td><td data-label="Tutar">{formatTRY(i.lineTotalKurus)}</td>
                </tr>
              ))}
            </tbody></table></div>
            <div className="lv-sum">
              <span className="muted">Ara toplam</span><span>{formatTRY(o.subtotalKurus)}</span>
              {o.discountKurus ? <><span className="muted">İndirim{o.couponCode ? ` (${o.couponCode})` : ""}</span><span>−{formatTRY(o.discountKurus)}</span></> : null}
              {o.loyaltyKurus ? <><span className="muted">Sadakat puanı</span><span>−{formatTRY(o.loyaltyKurus)}</span></> : null}
              <span className="muted">Kargo</span><span>{o.shippingKurus ? formatTRY(o.shippingKurus) : "Ücretsiz"}</span>
              <span className="muted">KDV (dahil)</span><span>{formatTRY(o.taxKurus)}</span>
              <span className="tot">Toplam</span><span className="tot">{formatTRY(o.totalKurus)}</span>
            </div>
            {o.note ? <div className="admin-flash ok" style={{ marginTop: 14 }}><strong>Müşteri notu:</strong> {o.note}</div> : null}
          </Panel>

          <Panel title="Kargo">
            {o.status === "PREPARING" ? null : <div id="kargo" />}
            {o.shipments.length ? o.shipments.map((s) => (
              <div key={s.id} className="review">
                <strong>{carrierName(s.carrier)}</strong> · {s.trackingNo} · <Pill>{SHIPMENT_LABELS[s.status]}</Pill> {s.isReturn ? <Pill>İade gönderisi</Pill> : null} {s.mode === "manual" ? <small className="muted">manuel takip</small> : null}
                {s.trackingUrl ? <> · <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer">Takip ↗︎</a></> : null}
                <ul className="small">{s.events.map((e) => <li key={e.id}>{tr(e.occurredAt)} · {SHIPMENT_LABELS[e.status as keyof typeof SHIPMENT_LABELS] ?? e.status} {e.message ?? ""} {e.location ?? ""}</li>)}</ul>
                {SHIPMENT_TRANSITIONS[s.status].length ? (
                  <form className="vform" action={addShipmentEvent}>
                    <input type="hidden" name="_back" value={back} /><input type="hidden" name="shipmentId" value={s.id} />
                    <div className="row3">
                      <label>Durum<select name="status">{SHIPMENT_TRANSITIONS[s.status].map((x) => <option key={x} value={x}>{SHIPMENT_LABELS[x]}</option>)}</select></label>
                      <label>Konum<input name="location" /></label>
                      <label>Açıklama<input name="message" /></label>
                    </div>
                    <button className="mini">Kargo hareketi ekle</button>
                  </form>
                ) : null}
              </div>
            )) : <p className="muted small">Henüz gönderi yok.</p>}
            {["SHIPPED", "DELIVERED", "PARTIALLY_REFUNDED"].includes(o.status) || (o.status === "PAID") ? (
              <details className="lv-adv"><summary>{o.status === "PAID" ? "Hazırlamayı atlayıp doğrudan kargoya ver" : "Ek gönderi veya iade gönderisi ekle"}</summary>
                <form className="vform" action={addShipment}>
                  <input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} />
                  <div className="row2">
                    <label>Kargo firması<select name="carrier">{[...Object.keys(CARRIER_TRACKING_URLS), "diger"].map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
                    <label>Takip numarası<input name="trackingNo" required /></label>
                  </div>
                  {o.status !== "PAID" ? <label className="check"><input type="checkbox" name="isReturn" /> Bu bir iade gönderisi</label> : null}
                  <button className="mini">Gönderi oluştur</button>
                </form>
              </details>
            ) : null}
            <p className="small muted">Kargo API bağlantısı yapılandırılana kadar takip manuel moddadır; müşteriye bu durum açıkça gösterilir.</p>
          </Panel>

          {refundable ? (
            <Panel title="İade (kısmi / tam)">
              <details className="lv-adv"><summary>İade oluştur</summary>
                <form className="vform" action={refund}>
                  <input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} />
                  {o.items.map((i) => <label key={i.id}>{i.productName} (en fazla {i.quantity - i.refundedQty})<input type="number" name={`qty_${i.id}`} min={0} max={i.quantity - i.refundedQty} defaultValue={0} /></label>)}
                  <label>Gerekçe<input name="reason" required /></label>
                  <label className="check"><input type="checkbox" name="restock" defaultChecked /> Ürünleri stoğa geri ekle</label>
                  <button className="btn">İadeyi oluştur</button>
                </form>
              </details>
              {o.refunds.length ? <Table head={["Tarih", "Tutar", "Gerekçe", "Durum"]} rows={o.refunds.map((r) => [tr(r.createdAt), formatTRY(r.amountKurus), r.reason, <>{REFUND_STATUS[r.status] ?? r.status}{r.returnRequestId ? <> · <Link href={`/admin/kargo/iadeler/${r.returnRequestId}`}>talep</Link></> : null}</>])} /> : null}
              {o.returns.length ? <p className="small">İade/değişim talepleri: {o.returns.map((x, k) => <span key={x.id}>{k ? ", " : ""}<Link href={`/admin/kargo/iadeler/${x.id}`}>{x.number}</Link> ({RETURN_STATUS_LABEL[x.status]})</span>)}</p> : null}
            </Panel>
          ) : null}

          <Panel title="Geçmiş ve notlar">
            <form className="vform" action={addNote}><input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} /><label>İç not (müşteri görmez)<input name="note" maxLength={1000} /></label><button className="mini">Not ekle</button></form>
            <ul className="lv-timeline">{o.events.map((e) => (
              <li key={e.id} className={e.kind === "note" ? "note" : undefined}>
                <strong>{EVENT_KIND[e.kind] ?? e.kind}</strong>{e.to ? <> · {e.from ? `${ORDER_LABELS[e.from as keyof typeof ORDER_LABELS] ?? e.from} → ` : ""}{ORDER_LABELS[e.to as keyof typeof ORDER_LABELS] ?? e.to}</> : null}{e.message ? <> · {e.message}</> : null}
                <br /><small className="muted">{tr(e.createdAt)}{e.actor ? ` · ${actorName(e.actor)}` : ""}</small>
              </li>
            ))}</ul>
          </Panel>
        </div>

        <div>
          <Panel title="Müşteri">
            <div className="lv-copy">
              <Link href={`/admin/musteriler/${o.customerId}`}><strong>{o.customer.name}</strong></Link><br />
              <a href={`mailto:${o.customer.email}`}>{o.customer.email}</a><br />
              {o.customer.phone ? <><a href={`tel:${o.customer.phone}`}>{o.customer.phone}</a><br /></> : null}
              <small className="muted">{customerOrders <= 1 ? "İlk siparişi" : `${customerOrders}. siparişi`}</small>
            </div>
          </Panel>
          <Panel title="Teslimat adresi">
            <p className="lv-copy">{addr.fullName}<br />{addr.phone}<br />{addr.line}<br />{addr.district} / {addr.city}{addr.postalCode ? ` ${addr.postalCode}` : ""}</p>
          </Panel>
          <Panel title="Fatura bilgisi">
            <p className="lv-copy">{billing.type === "CORPORATE" ? <>Kurumsal · {billing.companyName}<br />{billing.taxOffice} VD · VKN {billing.vkn}</> : <>Bireysel · {billing.fullName}{billing.tckn ? <><br />TCKN {billing.tckn.slice(0, 3)}*****{billing.tckn.slice(-3)}</> : null}</>}<br />{billing.address}<br />{billing.district} / {billing.city}</p>
            {o.invoices.length ? o.invoices.map((i) => (
              <div key={i.id} className="lv-inv-row">
                <p className="small" style={{ margin: "6px 0" }}>{i.kind === "IADE" ? "İade faturası" : "Fatura"} {i.number ?? ""} · {INV_STATUS[i.status] ?? i.status} {i.status === "ISSUED" ? (i.isLegal ? <Pill tone="ok">Yasal</Pill> : <Pill>TEST — yasal değil</Pill>) : i.status === "PENDING_MANUAL" ? <Pill tone="bad">Yüklenmeli</Pill> : null}{i.kind === "IADE" ? ` · ${formatTRY(i.totalKurus)}` : ""}{i.pdfUrl ? <> · <a href={i.pdfUrl} target="_blank" rel="noopener noreferrer">PDF ↗︎</a></> : null}{i.error ? <><br /><span className="lv-late">{i.error}</span></> : null}</p>
                {i.provider === "manual" && can(ctx.staff.role, ctx.staff.permissions, "finance") && i.status !== "CANCELLED" ? (
                  <details className="lv-adv" open={i.status === "PENDING_MANUAL"}><summary>{i.status === "ISSUED" ? "Faturayı değiştir" : i.kind === "IADE" ? "İade faturasını yükle" : "Faturayı yükle"}</summary>
                    <form className="vform" action={uploadInvoice} encType="multipart/form-data">
                      <input type="hidden" name="_back" value={back} /><input type="hidden" name="invoiceId" value={i.id} />
                      <label>Fatura numarası<input name="number" required maxLength={40} pattern="[A-Za-z0-9\-]{3,40}" defaultValue={i.number ?? ""} placeholder="ör. LVA2026000000123" /></label>
                      <label>Fatura PDF<input type="file" name="pdf" accept="application/pdf" required /></label>
                      <small className="muted">Tutar: {formatTRY(i.totalKurus)} · {i.kind === "E_FATURA" ? "e-Fatura (kurumsal)" : i.kind === "IADE" ? "iade" : "e-Arşiv (bireysel)"}. {i.kind !== "IADE" ? "Yükleyince müşteriye e-posta gider." : ""}</small>
                      <button className="mini primary">Kaydet</button>
                    </form>
                  </details>
                ) : null}
              </div>
            )) : <p className="muted small">Fatura henüz oluşturulmadı.</p>}
            {can(ctx.staff.role, ctx.staff.permissions, "finance") && !o.invoices.some((i) => i.kind !== "IADE" && !["CANCELLED", "FAILED"].includes(i.status)) ? <form action={retryInvoice} style={{ marginTop: 10 }}><input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} /><button className="mini">Fatura kaydını oluştur</button></form> : null}
          </Panel>
          <Panel title="Ödeme">
            {pay ? (
              <div className="lv-copy">
                <Pill tone={pay.status === "SUCCEEDED" ? "ok" : pay.status === "FAILED" ? "bad" : undefined}>{PAYMENT_LABELS[pay.status]}</Pill> · {formatTRY(pay.amountKurus)}<br />
                <small className="muted">{pay.provider.toUpperCase()} · {pay.mode === "live" ? "canlı" : pay.mode === "sandbox" ? "test modu" : "test sağlayıcı"} · {tr(pay.createdAt)}{pay.providerPayId ? ` · ref ${pay.providerPayId}` : ""}</small>
                {pay.failureReason ? <><br /><small className="lv-late">{pay.failureReason}</small></> : null}
                {o.payments.length > 1 ? <><br /><small className="muted">{o.payments.length} ödeme denemesi</small></> : null}
              </div>
            ) : <p className="muted small">Ödeme kaydı yok.</p>}
          </Panel>
          <Panel title="Trafik kaynağı">
            <p className="lv-copy">{o.trafficChannel ?? "Doğrudan"}{o.trafficSource ? <><br /><small className="muted">{o.trafficSource} / {o.trafficMedium ?? "—"}{o.trafficCampaign ? ` / ${o.trafficCampaign}` : ""}{o.gclid ? " · gclid" : ""}{attr?.landing ? ` · giriş ${attr.landing}` : ""}</small></> : <><br /><small className="muted">Kaynak bilgisi yok (doğrudan giriş veya çerez onayı verilmedi)</small></>}</p>
          </Panel>
          <Panel title="Diğer işlemler">
            {advanced.length ? (
              <details className="lv-adv"><summary>Durumu elle değiştir</summary>
                <form className="vform" action={setStatus}>
                  <input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} />
                  <label>Yeni durum<select name="status">{advanced.map((s) => <option key={s} value={s}>{ORDER_LABELS[s]}</option>)}</select></label>
                  <label>Not (isteğe bağlı)<input name="note" /></label>
                  <button className="mini">Durumu güncelle</button>
                </form>
              </details>
            ) : null}
            {["PENDING_PAYMENT", "PAYMENT_FAILED", "PAID", "PREPARING"].includes(o.status) ? (
              <details className="lv-adv"><summary>Siparişi iptal et</summary>
                <form className="vform" action={cancel}>
                  <input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} />
                  <label>İptal gerekçesi<input name="reason" required /></label>
                  <p className="hint">Stok ve kullanılan faydalar geri alınır; ödeme alındıysa iade başlatılır ve müşteriye bildirilir.</p>
                  <button className="mini">Siparişi iptal et</button>
                </form>
              </details>
            ) : <p className="muted small">Bu durumda iptal yerine iade kullanılır.</p>}
          </Panel>
        </div>
      </div>
    </>
  );
}
