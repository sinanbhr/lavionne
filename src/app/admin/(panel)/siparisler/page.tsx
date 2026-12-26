import { carrierName } from "@/lib/labels-shared";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS } from "@/lib/commerce/state";
import { ORDER_TABS, queueOrder, queueWhere, SLA_HOURS, tabCounts, tabOf, waiting } from "@/lib/services/order-queue";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, type SP } from "@/components/admin/ui";
import { PrintLabels, PrintSelected, SelectAll } from "@/components/admin/OrderBulk";
import { bulkPrepare, prepare } from "./actions";

const PER = 25;
const nowMs = () => Date.now();
const tr = (d: Date) => d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const tone = (s: string): "ok" | "bad" | undefined => (s === "DELIVERED" ? "ok" : ["CANCELLED", "PAYMENT_FAILED", "REFUNDED"].includes(s) ? "bad" : undefined);

export default async function Orders({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("orders");
  const sp = await searchParams;
  const tab = tabOf(sp.sekme);
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const where = queueWhere(sp);
  const [total, list, counts] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({
      where, orderBy: queueOrder(sp), skip: (page - 1) * PER, take: PER,
      include: { customer: { select: { name: true, email: true } }, items: { select: { productName: true, variantName: true, quantity: true, imageUrl: true } }, shipments: { where: { isReturn: false }, orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    tabCounts(sp.test),
  ]);
  const now = nowMs();
  const late = list.filter((o) => ["PAID", "PREPARING"].includes(o.status) && waiting(o.paidAt, now).late).length;
  const keep = (extra: Record<string, string | undefined>) => {
    const u = new URLSearchParams(Object.entries({ sekme: tab.key, q: sp.q, test: sp.test, ...extra }).filter(([, v]) => v) as [string, string][]);
    return `/admin/siparisler?${u}`;
  };
  const qs = new URLSearchParams(Object.entries({ q: sp.q, test: sp.test }).filter(([, v]) => v) as [string, string][]).toString();
  const back = keep({ sayfa: page > 1 ? String(page) : undefined });

  return (
    <>
      <AdminHeader title="Siparişler" sp={sp} />
      <div className="stats lv-tabbed">
        <Link className="stat lv-statlink" href={keep({ sekme: "yeni", sayfa: undefined })}><span>Yeni (hazırlanmayı bekliyor)</span><strong>{counts.yeni}</strong></Link>
        <Link className="stat lv-statlink" href={keep({ sekme: "hazirlaniyor", sayfa: undefined })}><span>Hazırlanıyor</span><strong>{counts.hazirlaniyor}</strong></Link>
        <Link className="stat lv-statlink" href={keep({ sekme: "kargoda", sayfa: undefined })}><span>Kargoda</span><strong>{counts.kargoda}</strong></Link>
        <Link className="stat lv-statlink" href={keep({ sekme: "odeme", sayfa: undefined })}><span>Ödeme bekleyen</span><strong>{counts.odeme}</strong></Link>
      </div>

      <nav className="lv-tabs" aria-label="Sipariş durumları">
        {ORDER_TABS.map((t) => (
          <Link key={t.key} href={keep({ sekme: t.key, sayfa: undefined })} className={t.key === tab.key ? "active" : ""} aria-current={t.key === tab.key ? "page" : undefined}>
            {t.label} <span>{counts[t.key]}</span>
          </Link>
        ))}
      </nav>

      <Panel title={tab.label} actions={<><span className="lv-desk"><PrintLabels /><PrintSelected /></span><a className="mini" href={`/admin/export/siparisler?${qs}`}>CSV dışa aktar</a></>}>
        <form className="lv-ordtools" method="get">
          <input type="hidden" name="sekme" value={tab.key} />
          <input name="q" defaultValue={sp.q} placeholder="Sipariş no, müşteri, e-posta, telefon veya takip no" aria-label="Sipariş ara" />
          <select name="test" defaultValue={sp.test ?? ""} aria-label="Sipariş türü"><option value="">Gerçek + test</option><option value="0">Yalnızca gerçek</option><option value="1">Yalnızca test</option></select>
          <button className="mini primary">Ara</button>
        </form>
        {late ? <div className="admin-flash err" role="note">{late} sipariş {SLA_HOURS} saatten uzun süredir hazırlanmayı bekliyor.</div> : null}
        <form id="toplu" action={bulkPrepare}><input type="hidden" name="_back" value={back} /></form>
        {list.length ? (
          <div className="tablewrap">
            <table className="vtable lv-ordtable lv-ordcards">
              <thead><tr><th><SelectAll /></th><th>Sipariş</th><th>Müşteri</th><th>Ürünler</th><th>Tutar</th><th>Durum</th><th>İşlem</th></tr></thead>
              <tbody>
                {list.map((o) => {
                  const w = waiting(o.status === "PAID" || o.status === "PREPARING" ? o.paidAt : null, now);
                  const first = o.items[0];
                  const qty = o.items.reduce((s, i) => s + i.quantity, 0);
                  const city = (o.shippingAddress as Record<string, string>)?.city ?? "";
                  const ship = o.shipments[0];
                  return (
                    <tr key={o.id} className={o.status === "PAID" ? "lv-new" : undefined}>
                      <td className="c-sel"><input type="checkbox" name="ids" value={o.id} form="toplu" aria-label={`${o.number} seç`} /></td>
                      <td className="c-no"><Link className="lv-cardlink" href={`/admin/siparisler/${o.id}`}><strong>{o.number}</strong></Link>{o.isTest ? <> <Pill>TEST</Pill></> : null}<br /><small>{tr(o.placedAt)}</small></td>
                      <td className="c-cust">{o.customer.name}<br /><small>{city || o.customer.email}</small></td>
                      <td className="c-items">
                        <div className="tableproduct">
                          {first?.imageUrl ? <img src={first.imageUrl} alt="" /> : null}
                          <div>{first ? <>{first.productName}{first.variantName !== "Standart" ? ` · ${first.variantName}` : ""} × {first.quantity}</> : "—"}<br /><small>{o.items.length > 1 ? `+${o.items.length - 1} ürün · ` : ""}{qty} adet</small></div>
                        </div>
                      </td>
                      <td className="c-total">{formatTRY(o.totalKurus)}</td>
                      <td className="c-state">
                        <Pill tone={tone(o.status)}>{ORDER_LABELS[o.status]}</Pill>
                        {w.text ? <><br /><small className={w.late ? "lv-late" : "muted"}>{w.text} bekliyor</small></> : null}
                        {ship ? <><br /><small>{carrierName(ship.carrier)} · {ship.trackingNo}</small></> : null}
                      </td>
                      <td className="c-act">
                        {o.status === "PAID" ? (
                          <form action={prepare}><input type="hidden" name="_back" value={back} /><input type="hidden" name="orderId" value={o.id} /><button className="mini primary">Hazırlamaya al</button></form>
                        ) : o.status === "PREPARING" ? (
                          <Link className="mini primary" href={`/admin/siparisler/${o.id}#kargo`}>Kargoya ver</Link>
                        ) : (
                          <Link className="mini" href={`/admin/siparisler/${o.id}`}>İncele</Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">{sp.q ? "Aramanızla eşleşen sipariş yok." : `"${tab.label}" durumunda sipariş yok.`}</div>}
        {list.some((o) => o.status === "PAID") ? <div className="btnrow lv-desk" style={{ marginTop: 12 }}><button className="mini" form="toplu">Seçilen yeni siparişleri hazırlamaya al</button></div> : null}
        {list.length ? <div className="lv-selbar" role="group" aria-label="Seçilen siparişler"><PrintLabels label="Kargo etiketi" /><PrintSelected label="Paketleme fişi" />{list.some((o) => o.status === "PAID") ? <button className="mini primary" form="toplu">Hazırlamaya al</button> : null}</div> : null}
        <Pager base="/admin/siparisler" page={page} pages={Math.ceil(total / PER)} params={{ sekme: tab.key, q: sp.q, test: sp.test }} />
        <p className="small muted">Yeni siparişler, ödemesi ödeme kuruluşu tarafından onaylandıktan sonra burada görünür. İşlem bekleyen siparişlerde en eski sipariş en üsttedir. İptal edilen siparişlerin stokları geri eklenir; kargoya geçişte takip numarası gerekir.</p>
      </Panel>
    </>
  );
}
