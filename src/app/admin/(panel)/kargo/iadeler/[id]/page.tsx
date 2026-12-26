import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { formatTRY } from "@/lib/money";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { RETURN_REASONS, RETURN_STATUS_LABEL, USAGE_LABEL, DECISION_LABEL, type Inspection, type ReturnLine } from "@/lib/services/returns";
import { REFUND_STATUS } from "@/lib/labels-shared";
import { approve, decide, objectionReply, receive, refundDone, refundRetry, reject } from "../actions";

const tr = (d: Date) => d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "short", timeStyle: "short" });

export default async function ReturnAdmin({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireStaffPage("orders");
  const { id } = await params;
  const sp = await searchParams;
  const r = await db.returnRequest.findUnique({
    where: { id },
    include: { order: { include: { items: true, customer: true, payments: { orderBy: { createdAt: "desc" }, take: 1 } } }, events: { orderBy: { createdAt: "asc" } }, exchangeOrder: { select: { id: true, number: true } } },
  });
  if (!r) notFound();
  const lines = r.items as ReturnLine[];
  const [variants, refunds, staff] = await Promise.all([
    db.productVariant.findMany({ where: { id: { in: lines.map((l) => l.exchangeVariantId).filter((x): x is string => !!x) } }, include: { product: { select: { name: true } } } }),
    db.refund.findMany({ where: { returnRequestId: r.id }, orderBy: { createdAt: "asc" } }),
    db.staffUser.findMany({ where: { id: { in: [r.decidedById, ...r.events.map((e) => e.actor?.replace("staff:", ""))].filter((x): x is string => !!x) } }, select: { id: true, name: true } }),
  ]);
  const who = (a: string | null) => !a ? "Sistem" : a === "customer" ? "Müşteri" : a.startsWith("staff:") ? staff.find((s) => s.id === a.slice(6))?.name ?? "Personel" : a;
  const ins = r.inspection as Inspection | null;
  const photos = (r.photos as string[] | null) ?? [];
  const reason = RETURN_REASONS[r.reason as keyof typeof RETURN_REASONS];
  const back = `/admin/kargo/iadeler/${r.id}`;
  const value = lines.reduce((s, l) => { const it = r.order.items.find((i) => i.id === l.orderItemId); return s + (it ? Math.round((it.lineTotalKurus * l.qty) / it.quantity) : 0); }, 0);
  const H = <><input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={r.id} /></>;
  return (
    <>
      <AdminHeader title={`${r.number} · ${r.type === "EXCHANGE" ? "Değişim" : "İade"} talebi`} sp={sp} desc={`${r.order.customer.name} · ${r.order.customer.email} · ${tr(r.requestedAt)}`} />
      <p className="btnrow"><Link className="mini" href="/admin/kargo/iadeler">← Tüm talepler</Link><Link className="mini" href={`/admin/siparisler/${r.orderId}`}>Sipariş {r.order.number}</Link> <Pill tone={r.status === "RESOLVED" ? "ok" : r.status === "REJECTED" ? "bad" : undefined}>{RETURN_STATUS_LABEL[r.status]}</Pill>{r.order.isTest ? <Pill>TEST</Pill> : null}</p>

      <div className="x-grid2">
        <Panel title="Müşterinin talebi">
          <Table head={["Ürün", "Adet", "Tutar", r.type === "EXCHANGE" ? "Yerine istenen" : ""]} rows={lines.map((l) => {
            const it = r.order.items.find((i) => i.id === l.orderItemId);
            const v = variants.find((x) => x.id === l.exchangeVariantId);
            return [<>{it?.productName}{it && it.variantName !== "Standart" ? ` · ${it.variantName}` : ""}<br /><small>{it?.sku}</small></>, `${l.qty}`, it ? formatTRY(Math.round((it.lineTotalKurus * l.qty) / it.quantity)) : "—", v ? <>{v.product.name}{v.name !== "Standart" ? ` · ${v.name}` : ""}<br /><small>{formatTRY(v.salePriceKurus ?? v.priceKurus)} · stok {v.stock - v.reserved}</small></> : ""];
          })} />
          <p><strong>Sebep:</strong> {reason?.label ?? r.reason}{reason?.defect ? <> <Pill tone="bad">Kusur / hasar bildirimi</Pill></> : null}</p>
          <p><strong>Kullanım beyanı:</strong> {USAGE_LABEL[r.usage as keyof typeof USAGE_LABEL] ?? r.usage}</p>
          {r.note ? <p><strong>Açıklama:</strong> {r.note}</p> : null}
          {photos.length ? <div className="lv-ret-thumbs">{photos.map((p) => <a key={p} href={p} target="_blank" rel="noopener noreferrer"><img src={p} alt="Müşteri fotoğrafı" /></a>)}</div> : <p className="small muted">Fotoğraf eklenmemiş.</p>}
          <p className="small muted">İade değeri (indirimler dağıtılmış): {formatTRY(value)} · Teslim: {r.order.deliveredAt ? tr(r.order.deliveredAt) : "—"}</p>
        </Panel>

        <Panel title="Karar adımı">
          {r.status === "REQUESTED" ? (
            <>
              <p className="small">1. Talebi inceleyin. Uygunsa onaylayın; müşteriye iade kargo talimatı gider. Açıkça uygun değilse (örn. süre dışı, fotoğrafta yakılmış mum) gerekçeyle reddedin.</p>
              <form className="vform" action={approve}>{H}<label>Müşteriye not (isteğe bağlı)<input name="note" maxLength={500} /></label><button className="btn">Onayla, gönderim talimatı yolla</button></form>
              <details className="lv-adv"><summary>Reddet</summary>
                <form className="vform" action={reject}>{H}<label>Ret gerekçesi (müşteriye iletilir)<textarea name="reason" required maxLength={1000} /></label><button className="btn">Talebi reddet</button></form>
              </details>
              <details className="lv-adv"><summary>Ürün onaysız geldi, doğrudan teslim al</summary><ReceiveForm H={H} /></details>
            </>
          ) : r.status === "APPROVED" ? (
            <>
              <p className="small">2. Ürün geldiğinde kolinin içini kontrol edin: eksiksiz mi, kullanılmış (yakılmış fitil, erimiş yüzey, koku) mı, hasarlı mı? Mümkünse fotoğraf çekin; karar bu kayda dayanır.</p>
              <ReceiveForm H={H} />
            </>
          ) : r.status === "RECEIVED" ? (
            <>
              <p className="small">3. Kontrol sonucuna göre karar verin. Gerekçe, kısmi iade ve retlerde zorunludur ve müşteriye iletilir.</p>
              <form className="vform lv-ret-decide" action={decide}>{H}
                <fieldset><legend>Karar</legend>
                  <label className="check"><input type="radio" name="decision" value="FULL_REFUND" defaultChecked={!ins?.used && !ins?.damaged && r.type !== "EXCHANGE"} required /> Tam iade ({formatTRY(value)})</label>
                  <label className="check"><input type="radio" name="decision" value="PARTIAL_REFUND" defaultChecked={!!ins?.used && !reason?.defect} /> Kısmi iade (değer kaybı düşülerek)</label>
                  {r.type === "EXCHANGE" ? <label className="check"><input type="radio" name="decision" value="EXCHANGE" defaultChecked={!ins?.used && !ins?.damaged} /> Değişim (yeni ürün ücretsiz gönderilir)</label> : null}
                  <label className="check"><input type="radio" name="decision" value="REJECT" /> Reddet (ürün müşteriye geri gönderilir)</label>
                </fieldset>
                <label>Değer kaybı, ₺ (yalnızca kısmi iadede)<input name="deduction" inputMode="decimal" placeholder="Örn. 150,00" /></label>
                <label>Gerekçe / müşteriye not<textarea name="note" maxLength={2000} placeholder="Örn. Mum yaklaşık 2 saat yakılmış; fitil ve yüzey kullanım izi taşıyor." /></label>
                <label className="check"><input type="checkbox" name="restock" defaultChecked={!!ins?.resellable} /> Ürünü stoğa geri ekle (satışa uygunsa)</label>
                <button className="btn">Kararı kaydet ve müşteriye bildir</button>
              </form>
              <p className="small muted">Para iadesi PayTR ile otomatik yapılır; test ödemelerinde gerçek para hareketi olmaz.</p>
            </>
          ) : (
            <>
              {r.status === "RESOLVED" && r.decision ? <p><strong>{DECISION_LABEL[r.decision]}</strong>{r.refundKurus ? ` · ${formatTRY(r.refundKurus)}` : ""}{r.deductionKurus ? ` (kesinti ${formatTRY(r.deductionKurus)})` : ""}{r.decidedById ? ` · ${who(`staff:${r.decidedById}`)}` : ""}</p> : null}
              {r.decisionNote ? <p className="small">{r.decisionNote}</p> : null}
              {r.exchangeOrder ? <p>Değişim siparişi: <Link href={`/admin/siparisler/${r.exchangeOrder.id}`}>{r.exchangeOrder.number}</Link> (kargoya hazırlanacaklarda görünür)</p> : null}
              {r.status === "REJECTED" ? <p className="small">Talep ön incelemede reddedildi.</p> : null}
              {r.status === "CANCELLED" ? <p className="small">Müşteri talebi iptal etti.</p> : null}
            </>
          )}
        </Panel>
      </div>

      {ins ? (
        <Panel title="Ürün kontrolü">
          <p>{ins.complete ? <Pill tone="ok">Eksiksiz</Pill> : <Pill tone="bad">Eksik</Pill>} {ins.used ? <Pill tone="bad">Kullanılmış</Pill> : <Pill tone="ok">Kullanılmamış</Pill>} {ins.damaged ? <Pill tone="bad">Hasarlı</Pill> : <Pill tone="ok">Hasarsız</Pill>} {ins.resellable ? <Pill tone="ok">Satışa uygun</Pill> : <Pill>Satışa uygun değil</Pill>}</p>
          {ins.note ? <p>{ins.note}</p> : null}
          {ins.photos.length ? <div className="lv-ret-thumbs">{ins.photos.map((p) => <a key={p} href={p} target="_blank" rel="noopener noreferrer"><img src={p} alt="Kontrol fotoğrafı" /></a>)}</div> : null}
          <p className="small muted">{who(`staff:${ins.by}`)} · {tr(new Date(ins.at))}</p>
        </Panel>
      ) : null}

      {refunds.length ? (
        <Panel title="Para iadesi">
          <Table head={["Tarih", "Tutar", "Durum", "Ayrıntı", ""]} rows={refunds.map((f) => [tr(f.createdAt), formatTRY(f.amountKurus), <Pill key="s" tone={f.status === "COMPLETED" ? "ok" : ["FAILED", "UNKNOWN", "PROVIDER_PENDING"].includes(f.status) ? "bad" : undefined}>{REFUND_STATUS[f.status] ?? f.status}</Pill>, <small key="d">{f.providerError ?? f.providerRef ?? ""}</small>,
            <div key="a" className="btnrow">
              {f.status === "FAILED" ? <form action={refundRetry}><input type="hidden" name="_back" value={back} /><input type="hidden" name="refundId" value={f.id} /><button className="mini">Tekrar dene</button></form> : null}
              {["FAILED", "UNKNOWN", "PROVIDER_PENDING"].includes(f.status) ? <form action={refundDone} className="btnrow"><input type="hidden" name="_back" value={back} /><input type="hidden" name="refundId" value={f.id} /><label className="check small"><input type="checkbox" name="confirm" required /> PayTR panelinde yapıldı</label><button className="mini">Tamamlandı işaretle</button></form> : null}
            </div>])} />
        </Panel>
      ) : null}

      {r.objection ? (
        <Panel title="Müşteri itirazı">
          <p>{r.objection}</p>
          <p className="small muted">{r.objectionAt ? tr(r.objectionAt) : ""}</p>
          {r.objectionReply ? <p><strong>Yanıtınız:</strong> {r.objectionReply}</p> : (
            <form className="vform" action={objectionReply}>{H}<label>Yanıt (müşteriye e-postayla gider)<textarea name="text" required maxLength={2000} /></label><button className="btn">Yanıtla</button></form>
          )}
          <p className="small muted">Gerekirse siparişten ek iade oluşturabilirsiniz. Anlaşma olmazsa müşteri Tüketici Hakem Heyeti&apos;ne başvurabilir; kontrol notu ve fotoğraflar delil olarak saklanır.</p>
        </Panel>
      ) : null}

      <Panel title="Geçmiş">
        <ul className="lv-timeline small">{r.events.map((e) => <li key={e.id}><time>{tr(e.createdAt)}</time> <strong>{who(e.actor)}</strong>{e.public ? "" : " (iç not)"}: <span style={{ whiteSpace: "pre-line" }}>{e.message}</span></li>)}</ul>
      </Panel>
    </>
  );
}

function ReceiveForm({ H }: { H: React.ReactNode }) {
  return (
    <form className="vform" action={receive} encType="multipart/form-data">{H}
      <fieldset><legend>Kontrol listesi</legend>
        <label className="check"><input type="checkbox" name="complete" defaultChecked /> Ürünler eksiksiz geldi</label>
        <label className="check"><input type="checkbox" name="used" /> Kullanılmış / yakılmış</label>
        <label className="check"><input type="checkbox" name="damaged" /> Hasarlı / kırık</label>
        <label className="check"><input type="checkbox" name="resellable" defaultChecked /> Tekrar satışa uygun</label>
      </fieldset>
      <label>Kontrol notu<textarea name="note" maxLength={2000} placeholder="Kullanılmış veya hasarlıysa ne gördüğünüzü yazın" /></label>
      <label>Fotoğraflar (en fazla 8)<input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple /></label>
      <button className="btn">Teslim alındı, kontrolü kaydet</button>
    </form>
  );
}
