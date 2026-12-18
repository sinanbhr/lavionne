import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/session";
import { formatTRY } from "@/lib/money";
import { getSetting } from "@/lib/settings";
import { RETURN_STATUS_LABEL, RETURN_REASONS, USAGE_LABEL, DECISION_LABEL, returnInstructions, type ReturnLine } from "@/lib/services/returns";
import { ApiButton, ApiForm } from "@/components/store/ApiForm";

export const metadata = { title: "İade / değişim talebi" };
const STEPS = ["REQUESTED", "APPROVED", "RECEIVED", "RESOLVED"] as const;
const STEP_LABEL = { REQUESTED: "Talep alındı", APPROVED: "Onaylandı", RECEIVED: "Ürün ulaştı", RESOLVED: "Sonuçlandı" };
const REFUND_LABEL: Record<string, string> = { APPROVED: "işleniyor", PROCESSING: "işleniyor", PROVIDER_PENDING: "işleniyor", UNKNOWN: "işleniyor", FAILED: "işleniyor", COMPLETED: "kartınıza iade edildi", REJECTED: "reddedildi" };

export default async function ReturnDetail({ params }: { params: Promise<{ no: string }> }) {
  const c = await requireCustomer();
  const { no } = await params;
  const r = await db.returnRequest.findFirst({
    where: { number: no, customerId: c.id },
    include: { order: { include: { items: true } }, events: { where: { public: true }, orderBy: { createdAt: "asc" } }, exchangeOrder: { select: { number: true } } },
  });
  if (!r) notFound();
  const refund = r.refundId ? await db.refund.findUnique({ where: { id: r.refundId } }) : null;
  const lines = (r.items as ReturnLine[]);
  const variants = await db.productVariant.findMany({ where: { id: { in: lines.map((l) => l.exchangeVariantId).filter((x): x is string => !!x) } }, include: { product: { select: { name: true } } } });
  const instructions = r.status === "APPROVED" ? returnInstructions(await getSetting("returns"), (await getSetting("company")).address) : null;
  const stepIdx = STEPS.indexOf(r.status as (typeof STEPS)[number]);
  const photos = (r.photos as string[] | null) ?? [];
  return (
    <>
      <p className="small"><Link href="/hesabim/iadeler">← İade ve değişimlerim</Link></p>
      <h1 style={{ marginTop: 0 }}>{r.number}</h1>
      <p><span className="pill">{RETURN_STATUS_LABEL[r.status]}</span> <span className="small muted">{r.type === "EXCHANGE" ? "Değişim" : "İade"} · Sipariş <Link href={`/hesabim/siparisler/${r.order.number}`}>{r.order.number}</Link></span></p>
      {stepIdx >= 0 ? (
        <ol className="lv-ret-steps" aria-label="Talep durumu">
          {STEPS.map((s, i) => <li key={s} className={i < stepIdx ? "done" : i === stepIdx ? "now" : ""}>{STEP_LABEL[s]}</li>)}
        </ol>
      ) : null}

      {instructions ? (
        <section className="lv-card lv-ret-ship">
          <h2>Ürünü nasıl gönderirim?</h2>
          <p style={{ whiteSpace: "pre-line" }}>{instructions}</p>
          <p className="small muted">Kolinin üzerine veya içine talep numaranızı (<strong>{r.number}</strong>) yazmayı unutmayın.</p>
        </section>
      ) : null}

      {r.status === "RESOLVED" && r.decision ? (
        <section className="lv-card">
          <h2>Sonuç: {DECISION_LABEL[r.decision]}</h2>
          {r.decisionNote ? <p style={{ whiteSpace: "pre-line" }}>{r.decisionNote}</p> : null}
          {r.deductionKurus ? <p className="small">Değer kaybı kesintisi: {formatTRY(r.deductionKurus)}</p> : null}
          {r.refundKurus ? <p>İade tutarı: <strong>{formatTRY(r.refundKurus)}</strong>{refund ? ` · ${REFUND_LABEL[refund.status] ?? "işleniyor"}` : ""}</p> : null}
          {refund && refund.status !== "COMPLETED" ? <p className="small muted">Bankanıza bağlı olarak tutarın kartınıza yansıması birkaç iş günü sürebilir.</p> : null}
          {r.exchangeOrder ? <p>Yeni ürününüz için sipariş: <Link href={`/hesabim/siparisler/${r.exchangeOrder.number}`}><strong>{r.exchangeOrder.number}</strong></Link></p> : null}
          {(r.decision === "REJECT" || r.decision === "PARTIAL_REFUND") && !r.objection ? (
            <details className="lv-ret-obj"><summary>Bu karara itiraz et</summary>
              <ApiForm action="/api/account/returns/itiraz" extra={{ number: r.number }} success="İtirazınız alındı; en kısa sürede yanıtlayacağız.">
                <label>İtiraz gerekçeniz<textarea name="text" required minLength={10} maxLength={2000} /></label>
                <button className="btn">İtirazı gönder</button>
              </ApiForm>
              <p className="small muted">Anlaşamamamız hâlinde Tüketici Hakem Heyeti&apos;ne başvurma hakkınız saklıdır.</p>
            </details>
          ) : null}
          {r.objection ? <p className="small">İtirazınız: {r.objection}{r.objectionReply ? <><br /><strong>Yanıtımız:</strong> {r.objectionReply}</> : <><br /><em>Yanıt bekleniyor.</em></>}</p> : null}
        </section>
      ) : null}

      <section className="lv-card">
        <h2>Talep</h2>
        {lines.map((l) => {
          const it = r.order.items.find((i) => i.id === l.orderItemId);
          const v = variants.find((x) => x.id === l.exchangeVariantId);
          return <p key={l.orderItemId}>{l.qty} × {it?.productName ?? "Ürün"}{it && it.variantName !== "Standart" ? ` (${it.variantName})` : ""}{v ? <> → <strong>{v.product.name}{v.name !== "Standart" ? ` (${v.name})` : ""}</strong></> : null}</p>;
        })}
        <p className="small">Sebep: {RETURN_REASONS[r.reason as keyof typeof RETURN_REASONS]?.label ?? r.reason} · {USAGE_LABEL[r.usage as keyof typeof USAGE_LABEL] ?? r.usage}</p>
        {r.note ? <p className="small">Açıklamanız: {r.note}</p> : null}
        {photos.length ? <div className="lv-ret-thumbs">{photos.map((p) => <a key={p} href={p} target="_blank" rel="noopener noreferrer"><img src={p} alt="Talep fotoğrafı" /></a>)}</div> : null}
      </section>

      <section className="lv-card">
        <h2>Geçmiş</h2>
        <ul className="lv-timeline small">{r.events.map((e) => <li key={e.id}><time>{e.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short" })}</time> {e.message}</li>)}</ul>
      </section>
      {["REQUESTED", "APPROVED"].includes(r.status) ? <p><ApiButton action="/api/account/returns/iptal" body={{ number: r.number }} label="Talebi iptal et" confirm="Talep iptal edilsin mi?" /></p> : null}
    </>
  );
}
