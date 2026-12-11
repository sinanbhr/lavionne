import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS, ORDER_TRANSITIONS, PAYMENT_LABELS, SHIPMENT_LABELS, SHIPMENT_TRANSITIONS } from "@/lib/commerce/state";
import { CARRIER_TRACKING_URLS } from "@/lib/integrations/shipping";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { addNote, addShipment, addShipmentEvent, cancel, refund, retryInvoice, setStatus } from "../actions";

export default async function OrderDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireStaffPage("orders");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const o = await db.order.findUnique({
    where: { id },
    include: { customer: true, items: true, payments: { orderBy: { createdAt: "desc" } }, shipments: { include: { events: { orderBy: { occurredAt: "desc" } } } }, invoices: true, refunds: true, events: { orderBy: { createdAt: "desc" } } },
  });
  if (!o) notFound();
  const back = `/admin/siparisler/${o.id}`;
  const addr = o.shippingAddress as Record<string, string>;
  const billing = o.billing as Record<string, string>;
  const next = ORDER_TRANSITIONS[o.status].filter((s) => !["CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED", "SHIPPED"].includes(s));
  return (
    <>
      <AdminHeader title={`Sipariş ${o.number}`} sp={sp} />
      <p style={{ marginTop: 10 }}><Pill>{ORDER_LABELS[o.status]}</Pill> {o.isTest ? <Pill>TEST — gerçek tahsilat yok</Pill> : null} {o.isDemo ? <Pill>DEMO</Pill> : null} <Link className="small" href="/admin/siparisler">← Tüm siparişler</Link></p>
      <div className="stats">
        <div className="stat"><span>Toplam</span><strong>{formatTRY(o.totalKurus)}</strong></div>
        <div className="stat"><span>İndirim</span><strong>{formatTRY(o.discountKurus + o.loyaltyKurus)}</strong></div>
        <div className="stat"><span>Kargo</span><strong>{formatTRY(o.shippingKurus)}</strong></div>
        <div className="stat"><span>KDV (dahil)</span><strong>{formatTRY(o.taxKurus)}</strong></div>
      </div>
      <Panel title="Ürünler">
        <Table head={["Ürün", "SKU", "Adet", "Birim", "İndirim", "Tutar", "İade"]} rows={o.items.map((i) => [i.productName + (i.variantName !== "Standart" ? ` · ${i.variantName}` : ""), i.sku, i.quantity, formatTRY(i.unitPriceKurus), formatTRY(i.discountKurus), formatTRY(i.lineTotalKurus), i.refundedQty || "—"])} />
        {o.couponCode ? <p className="small">Kupon: {o.couponCode}</p> : null}
        {o.note ? <p className="small">Müşteri notu: {o.note}</p> : null}
      </Panel>
      <Panel title="Müşteri, teslimat ve fatura">
        <div className="kv">
          <span className="muted">Müşteri</span><span><Link href={`/admin/musteriler/${o.customerId}`}>{o.customer.name}</Link> · {o.customer.email}</span>
          <span className="muted">Teslimat</span><span>{addr.fullName} · {addr.phone}<br />{addr.line}, {addr.district}/{addr.city}</span>
          <span className="muted">Fatura</span><span>{billing.type === "CORPORATE" ? `Kurumsal · ${billing.companyName} · ${billing.taxOffice} VD · VKN ${billing.vkn}` : `Bireysel · ${billing.fullName}${billing.tckn ? ` · TCKN ${billing.tckn.slice(0, 3)}*****${billing.tckn.slice(-3)}` : ""}`}<br />{billing.address}, {billing.district}/{billing.city}</span>
        </div>
      </Panel>
      <Panel title="Durum">
        {next.length ? (
          <form className="vform" action={setStatus}>
            <input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} />
            <div className="row2">
              <label>Yeni durum<select name="status">{next.map((s) => <option key={s} value={s}>{ORDER_LABELS[s]}</option>)}</select></label>
              <label>Not (isteğe bağlı)<input name="note" /></label>
            </div>
            <button className="btn">Durumu güncelle</button>
          </form>
        ) : <p className="muted small">Bu durumdan manuel geçiş yok.</p>}
        {["PENDING_PAYMENT", "PAYMENT_FAILED", "PAID", "PREPARING"].includes(o.status) ? (
          <form className="vform" action={cancel}>
            <input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} />
            <label>İptal gerekçesi<input name="reason" required /></label>
            <button className="mini">Siparişi iptal et</button>
          </form>
        ) : null}
      </Panel>
      <Panel title="Ödeme">
        <Table head={["Sağlayıcı", "Mod", "Durum", "Tutar", "Sağlayıcı ref.", "Tarih"]} rows={o.payments.map((p) => [p.provider, p.mode, <Pill key="s" tone={p.status === "SUCCEEDED" ? "ok" : p.status === "FAILED" ? "bad" : undefined}>{PAYMENT_LABELS[p.status]}</Pill>, formatTRY(p.amountKurus), p.providerPayId ?? "—", p.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })])} />
        {o.payments.find((p) => p.failureReason) ? <p className="small">Son hata: {o.payments.find((p) => p.failureReason)!.failureReason}</p> : null}
      </Panel>
      <Panel title="Kargo">
        {o.shipments.map((s) => (
          <div key={s.id} className="review">
            <strong>{s.carrier}</strong> · {s.trackingNo} · <Pill>{SHIPMENT_LABELS[s.status]}</Pill> {s.isReturn ? <Pill>İade gönderisi</Pill> : null} {s.mode === "manual" ? <small className="muted">manuel takip</small> : null}
            {s.trackingUrl ? <> · <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer">Takip ↗</a></> : null}
            <ul className="small">{s.events.map((e) => <li key={e.id}>{e.occurredAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })} · {SHIPMENT_LABELS[e.status as keyof typeof SHIPMENT_LABELS] ?? e.status} {e.message ?? ""} {e.location ?? ""}</li>)}</ul>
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
        ))}
        {["PAID", "PREPARING", "SHIPPED", "DELIVERED", "PARTIALLY_REFUNDED"].includes(o.status) ? (
          <form className="vform" action={addShipment}>
            <input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} />
            <div className="row2">
              <label>Kargo firması<select name="carrier">{[...Object.keys(CARRIER_TRACKING_URLS), "diger"].map((c) => <option key={c} value={c}>{c}</option>)}</select></label>
              <label>Takip numarası<input name="trackingNo" required /></label>
            </div>
            <label className="check"><input type="checkbox" name="isReturn" /> Bu bir iade gönderisi</label>
            <button className="btn">Gönderi oluştur</button>
            <p className="hint">Kargo API bağlantısı yapılandırılana kadar takip manuel moddadır; müşteriye bu durum açıkça gösterilir.</p>
          </form>
        ) : null}
      </Panel>
      {["PAID", "PREPARING", "SHIPPED", "DELIVERED", "PARTIALLY_REFUNDED"].includes(o.status) ? (
        <Panel title="İade (kısmi / tam)">
          <form className="vform" action={refund}>
            <input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} />
            {o.items.map((i) => <label key={i.id}>{i.productName} (en fazla {i.quantity - i.refundedQty})<input type="number" name={`qty_${i.id}`} min={0} max={i.quantity - i.refundedQty} defaultValue={0} /></label>)}
            <label>Gerekçe<input name="reason" required /></label>
            <label className="check"><input type="checkbox" name="restock" defaultChecked /> Ürünleri stoğa geri ekle</label>
            <button className="btn">İadeyi oluştur</button>
          </form>
          {o.refunds.length ? <Table head={["Tarih", "Tutar", "Gerekçe", "Durum"]} rows={o.refunds.map((r) => [r.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" }), formatTRY(r.amountKurus), r.reason, r.status])} /> : null}
        </Panel>
      ) : null}
      <Panel title="Fatura">
        <Table head={["Tür", "Numara", "Durum", "Yasal", "Hata"]} rows={o.invoices.map((i) => [i.kind, i.number ?? "—", i.status, i.isLegal ? <Pill key="l" tone="ok">Evet</Pill> : <Pill key="l">TEST — yasal belge değil</Pill>, i.error ?? ""])} empty="Fatura henüz oluşturulmadı." />
        <form action={retryInvoice} style={{ marginTop: 10 }}><input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} /><button className="mini">Fatura işlemini (yeniden) başlat</button></form>
      </Panel>
      <Panel title="Geçmiş ve notlar">
        <form className="vform" action={addNote}><input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} /><label>İç not<input name="note" /></label><button className="mini">Not ekle</button></form>
        <ul className="small">{o.events.map((e) => <li key={e.id}>{e.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })} · {e.kind} {e.from ? `${e.from} → ` : ""}{e.to ?? ""} {e.message ?? ""} <span className="muted">({e.actor})</span></li>)}</ul>
      </Panel>
    </>
  );
}
