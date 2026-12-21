import Link from "next/link";
import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { executive, pctChange } from "@/lib/services/executive";
import { PRESETS, resolveRange } from "@/lib/services/date-range";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS } from "@/lib/commerce/state";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, type SP } from "@/components/admin/ui";
import { ShareBar, Sparkline, TrendChart } from "@/components/admin/ExecCharts";

/** Değişim etiketi: ok + yüzde + metin (renk tek başına anlam taşımaz). */
function Delta({ cur, prev, inverse = false, unit = "%" }: { cur: number; prev: number; inverse?: boolean; unit?: string }) {
  const p = unit === "puan" ? cur - prev : pctChange(cur, prev);
  if (p === null) return <span className="x-delta flat">{cur > 0 ? "Önceki dönemde veri yok" : "—"}</span>;
  if (Math.abs(p) < 0.5) return <span className="x-delta flat">→ Değişim yok</span>;
  const up = p > 0, good = inverse ? !up : up;
  return <span className={`x-delta ${good ? "good" : "bad"}`}>{up ? "▲" : "▼"} {Math.abs(p).toLocaleString("tr-TR", { maximumFractionDigits: 1 })}{unit === "puan" ? " puan" : "%"} <small>önceki döneme göre</small></span>;
}

function Kpi({ label, value, delta, spark, hint, href }: { label: string; value: ReactNode; delta?: ReactNode; spark?: ReactNode; hint?: ReactNode; href?: string }) {
  const body = (
    <>
      <span className="x-kpi-label">{label}</span>
      <strong className="x-kpi-value">{value}</strong>
      {delta}
      {hint ? <span className="x-kpi-hint">{hint}</span> : null}
      {spark}
    </>
  );
  return href ? <Link className="x-kpi" href={href}>{body}</Link> : <div className="x-kpi">{body}</div>;
}

function Todo({ n, label, href, tone = "warn", done }: { n: number; label: string; href: string; tone?: "warn" | "bad"; done: string }) {
  return n > 0
    ? <Link className={`x-todo ${tone}`} href={href}><strong>{n}</strong><span>{label}</span><em>Aç →</em></Link>
    : <div className="x-todo ok"><strong>✓</strong><span>{done}</span></div>;
}

export default async function Dashboard({ searchParams }: { searchParams: SP }) {
  const { staff } = await requireStaffPage("dashboard");
  const sp = await searchParams;
  const r = resolveRange(sp);
  const includeTest = sp.test === "1";
  const t = includeTest ? "&test=1" : "";
  const keep = r.key === "ozel" ? `bas=${r.bas}&bit=${r.bit}` : `donem=${r.key}`;
  const [x, recent] = await Promise.all([
    executive(r.from, r.to, includeTest),
    db.order.findMany({ where: { isDemo: false, ...(includeTest ? {} : { isTest: false }), status: { notIn: ["PENDING_PAYMENT"] } }, orderBy: { placedAt: "desc" }, take: 6, include: { customer: { select: { name: true } } } }),
  ]);
  const { cur, prev, todo } = x;
  const hour = Number(new Intl.DateTimeFormat("tr-TR", { timeZone: "Europe/Istanbul", hour: "numeric", hour12: false }).format(new Date()));
  const greet = hour < 12 ? "Günaydın" : hour < 18 ? "İyi günler" : "İyi akşamlar";
  const first = staff.name.split(" ")[0];
  const openTodos = todo.awaitingPrep + todo.preparing + todo.pendingReviews + todo.failedMsgs + todo.failedInvoices + todo.openRefunds + todo.outOfStock;
  const ordersSeries = x.curDaily.map((d) => d.orders);
  const salesSeries = x.curDaily.map((d) => d.total);
  const avgSeries = x.curDaily.map((d) => (d.orders ? d.total / d.orders : 0));
  const empty = cur.count === 0;
  const catalogHasCost = (await db.productVariant.count({ where: { costKurus: { gt: 0 }, product: { isDemo: false } } })) > 0;
  const profitValue = cur.hasCostData ? formatTRY(cur.grossProfit) : empty ? formatTRY(0) : catalogHasCost ? "Maliyet yok" : "Maliyet girilmedi";
  const profitNote = cur.hasCostData ? null : empty ? "Bu dönemde satış yok" : catalogHasCost ? "Bu dönemde satılan ürünlerde maliyet kayıtlı değildi" : "Ürünlere maliyet girin";
  const maxProd = Math.max(1, ...x.topProducts.map((p) => p.revenue));
  const mix = x.mixCur;

  return (
    <>
      <AdminHeader title="Genel bakış" sp={sp} desc={`${greet} ${first}. İşletmenin ${r.label.toLowerCase()} özeti, önceki eşit dönemle karşılaştırmalı.`} />

      <div className="x-period">
        <nav className="x-chips" aria-label="Dönem">
          {PRESETS.map(([k, l]) => <Link key={k} className={`x-chip${k === r.key ? " on" : ""}`} href={`/admin?donem=${k}${t}`} aria-current={k === r.key ? "true" : undefined}>{l}</Link>)}
        </nav>
        <div className="x-period-tools">
          <Link className={`x-chip${includeTest ? " on" : ""}`} href={`/admin?${keep}${includeTest ? "" : "&test=1"}`}>{includeTest ? "✓ Test siparişleri dahil" : "Test siparişlerini dahil et"}</Link>
          <details className="x-custom" open={r.key === "ozel"}>
            <summary className={r.key === "ozel" ? "on" : undefined}>Özel tarih</summary>
            <form method="get" action="/admin">
              <label>Başlangıç <input type="date" name="bas" defaultValue={r.bas} max={r.bit} required /></label>
              <label>Bitiş <input type="date" name="bit" defaultValue={r.bit} required /></label>
              {includeTest ? <input type="hidden" name="test" value="1" /> : null}
              <button className="mini primary">Uygula</button>
            </form>
          </details>
        </div>
      </div>
      <p className="muted small" style={{ margin: "8px 0 0" }}>Gösterilen dönem: <strong>{r.label}</strong>{includeTest ? " · test siparişleri dahil" : " · test siparişleri hariç"}</p>

      <section className="x-section">
        <h3 className="x-h">{openTodos ? `Bugün ilgilenmeniz gerekenler` : "Bugün her şey yolunda"}</h3>
        <div className="x-todos">
          <Todo n={todo.awaitingPrep} label={`yeni sipariş hazırlanmayı bekliyor${todo.late ? ` · ${todo.late} tanesi 24 saati geçti` : ""}`} href="/admin/siparisler?durum=PAID" tone={todo.late ? "bad" : "warn"} done="Bekleyen yeni sipariş yok" />
          <Todo n={todo.preparing} label="sipariş hazırlanıyor, kargoya verilecek" href="/admin/siparisler?durum=PREPARING" done="Kargoya verilecek paket yok" />
          <Todo n={todo.outOfStock} label={`ürün çeşidi tükendi${todo.lowStock ? ` · ${todo.lowStock} kritik stokta` : ""}`} href={todo.outOfStock ? "/admin/urunler?sekme=tukendi" : "/admin/urunler?sekme=kritik"} tone="bad" done={todo.lowStock ? `${todo.lowStock} ürün kritik stokta, tükenen yok` : "Stoklar yeterli"} />
          <Todo n={todo.pendingReviews} label="yorum onay bekliyor" href="/admin/yorumlar" done="Onay bekleyen yorum yok" />
          <Todo n={todo.openRefunds} label="iade talebi açık" href="/admin/kargo" done="Açık iade yok" />
          <Todo n={todo.failedMsgs + todo.failedInvoices} label={`gönderilemeyen ${[todo.failedMsgs ? `${todo.failedMsgs} e-posta/SMS` : "", todo.failedInvoices ? `${todo.failedInvoices} fatura` : ""].filter(Boolean).join(", ")}`} href={todo.failedInvoices ? "/admin/finans" : "/admin/iletisim"} tone="bad" done="E-posta ve faturalar sorunsuz" />
        </div>
      </section>

      <section className="x-section">
        <h3 className="x-h">Dönemin özeti</h3>
        {empty ? <p className="x-empty">Bu dönemde ödenmiş sipariş yok.{includeTest ? "" : " Test siparişlerini görmek için “Test siparişlerini dahil et”e basın."}</p> : null}
        <div className="x-kpis">
          <Kpi label="Net satış" value={formatTRY(cur.net)} delta={<Delta cur={cur.net} prev={prev.net} />} spark={<Sparkline values={salesSeries} label="Günlük satış eğilimi" />} hint={`Brüt ${formatTRY(cur.gross)} · iade ${formatTRY(cur.refunded)}`} href="/admin/finans" />
          <Kpi label="Ödenen sipariş" value={cur.count.toLocaleString("tr-TR")} delta={<Delta cur={cur.count} prev={prev.count} />} spark={<Sparkline values={ordersSeries} label="Günlük sipariş eğilimi" />} hint={cur.cancelled ? `${cur.cancelled} ödeme sonrası iptal` : "Ödeme sonrası iptal yok"} href="/admin/siparisler" />
          <Kpi label="Ortalama sepet" value={formatTRY(cur.avgBasket)} delta={<Delta cur={cur.avgBasket} prev={prev.avgBasket} />} spark={<Sparkline values={avgSeries} label="Günlük ortalama sepet" />} hint="Sipariş başına ödenen tutar" />
          <Kpi label="Müşteri" value={mix.buyers.toLocaleString("tr-TR")} delta={<Delta cur={mix.buyers} prev={x.mixPrev.buyers} />} hint={<>{mix.fresh} yeni · {mix.returning} tekrar eden{mix.buyers ? ` (%${Math.round((mix.returning / mix.buyers) * 100)} sadık)` : ""}</>} href="/admin/musteriler" />
        </div>
        <div className="x-kpis small">
          <Kpi label="Brüt kâr (KDV hariç)" value={profitValue} delta={cur.hasCostData ? <Delta cur={cur.grossProfit} prev={prev.grossProfit} /> : <span className="x-delta flat">{profitNote}</span>} hint={x.margin !== null ? `Kâr marjı %${x.margin.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}` : undefined} href={cur.hasCostData || catalogHasCost ? "/admin/reklam" : "/admin/urunler"} />
          <Kpi label="İade oranı" value={`%${x.refundRate.toLocaleString("tr-TR", { maximumFractionDigits: 1 })}`} delta={<Delta cur={x.refundRate} prev={x.prevRefundRate} inverse unit="puan" />} hint={`${cur.refundCount} iade kaydı`} href="/admin/kargo" />
          <Kpi label="Reklam harcaması" value={formatTRY(x.adSpend)} hint={x.adSpend ? `ROAS ${(cur.gross / x.adSpend).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} · her 1 ₺ reklam ${(cur.gross / x.adSpend).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ₺ satış` : "Harcama girilmedi"} href="/admin/reklam" />
          <Kpi label="Kargoya hazırlanacak" value={cur.pendingShip} hint={todo.late ? `${todo.late} sipariş 24 saati geçti` : "Gecikme yok"} href="/admin/siparisler?durum=PAID" />
        </div>
      </section>

      <div className="x-grid2">
        <Panel title="Satış eğilimi">
          {x.curDaily.length ? <TrendChart cur={x.curDaily} prev={x.prevDaily} /> : null}
          <p className="small muted" style={{ marginTop: 6 }}>Bir günün üzerine gelince tutarı ve sipariş sayısını görürsünüz.</p>
        </Panel>
        <Panel title="Satış kanalları" actions={<Link className="mini" href={`/admin/reklam?${keep}${t}`}>Ayrıntı</Link>}>
          {x.channels.length ? (
            <ul className="x-list">
              {x.channels.map((c) => (
                <li key={c.key}>
                  <div className="x-row"><span>{c.key}</span><strong>{formatTRY(c.revenue)}</strong></div>
                  <ShareBar pct={x.channels[0]!.revenue ? (c.revenue / x.channels[0]!.revenue) * 100 : 0} />
                  <small className="muted">{c.orders} sipariş{c.adSpend ? ` · harcama ${formatTRY(c.adSpend)} · ROAS ${c.roas?.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) ?? "—"}` : ""}</small>
                </li>
              ))}
            </ul>
          ) : <p className="muted">Bu dönemde kanal verisi yok.</p>}
        </Panel>
      </div>

      <div className="x-grid2 even">
        <Panel title="En çok satan ürünler" actions={<Link className="mini" href="/admin/urunler">Ürünler</Link>}>
          {x.topProducts.length ? (
            <ol className="x-products">
              {x.topProducts.map((p, i) => (
                <li key={p.productId}>
                  <span className="rank">{i + 1}</span>
                  {p.image ? <img src={p.image} alt="" /> : <span className="ph" />}
                  <div>
                    <div className="x-row"><Link href={`/admin/urunler/${p.productId}`}>{p.name}</Link><strong>{formatTRY(p.revenue)}</strong></div>
                    <ShareBar pct={(p.revenue / maxProd) * 100} />
                    <small className="muted">{p.qty} adet</small>
                  </div>
                </li>
              ))}
            </ol>
          ) : <p className="muted">Bu dönemde satış yok.</p>}
        </Panel>
        <Panel title="Kategorilere göre satış">
          {x.topCategories.length ? (
            <ul className="x-list">
              {x.topCategories.map((c) => (
                <li key={c.name}>
                  <div className="x-row"><span>{c.name}</span><strong>%{c.share.toLocaleString("tr-TR", { maximumFractionDigits: 0 })}</strong></div>
                  <ShareBar pct={c.share} />
                  <small className="muted">{formatTRY(c.revenue)} · {c.qty} adet</small>
                </li>
              ))}
            </ul>
          ) : <p className="muted">Bu dönemde satış yok.</p>}
        </Panel>
      </div>

      <div className="x-grid2">
        <Panel title="Son siparişler" actions={<Link className="mini" href="/admin/siparisler">Tümü</Link>}>
          {recent.length ? (
            <ul className="x-feed">
              {recent.map((o) => (
                <li key={o.id}>
                  <Link href={`/admin/siparisler/${o.id}`}>
                    <span><span className="x-feed-no"><strong>{o.number}</strong>{o.isTest ? <Pill>TEST</Pill> : null}</span><small className="muted">{o.customer.name} · {o.placedAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</small></span>
                    <span className="end"><strong>{formatTRY(o.totalKurus)}</strong><Pill tone={o.status === "DELIVERED" ? "ok" : ["CANCELLED", "PAYMENT_FAILED", "REFUNDED"].includes(o.status) ? "bad" : undefined}>{ORDER_LABELS[o.status]}</Pill></span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <p className="muted">Henüz sipariş yok.</p>}
        </Panel>
        <Panel title="Hızlı işlemler">
          <div className="x-quick">
            <Link href="/admin/urunler/yeni">＋ Yeni ürün</Link>
            <Link href="/admin/kuponlar">％ Kupon oluştur</Link>
            <Link href="/admin/siparisler?durum=PAID">▤ Sipariş kuyruğu</Link>
            <Link href="/admin/vitrin">◧ Vitrini düzenle</Link>
            <Link href="/admin/reklam">↗︎ Reklam ve kârlılık</Link>
            <Link href="/" target="_blank">⌂ Mağazayı aç</Link>
          </div>
        </Panel>
      </div>
    </>
  );
}
