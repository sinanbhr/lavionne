import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { getSetting } from "@/lib/settings";
import { formatTRY } from "@/lib/money";
import { CHANNELS } from "@/lib/attribution";
import { ga4ServerReady } from "@/lib/services/conversions";
import { marketingReport, profitOf, roasOf, spendDayRange, type ReportRow } from "@/lib/services/marketing-report";
import { cfg, loadSecrets } from "@/lib/secrets";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Stat, Table, type SP } from "@/components/admin/ui";
import { addAdSpend, deleteAdSpend } from "./actions";
import { promoStats } from "@/lib/services/promos";
import { PROMO_KEYS, PROMO_LABEL } from "@/lib/promos";

const RANGES = [7, 30, 90, 365] as const;
const isoDay = (d: Date) => new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 10);
/** Tarih aralığı (Türkiye saatiyle gün başı). Bileşen dışında: saat okuması render saflığını bozmasın. */
function range(sp: Record<string, string | undefined>) {
  const custom = /^\d{4}-\d{2}-\d{2}$/.test(sp.bas ?? "") && /^\d{4}-\d{2}-\d{2}$/.test(sp.bit ?? "");
  const days = RANGES.includes(Number(sp.gun) as never) ? Number(sp.gun) : 30;
  const to = custom ? new Date(`${sp.bit}T00:00:00+03:00`).getTime() + 864e5 : Date.now();
  const from = custom ? new Date(`${sp.bas}T00:00:00+03:00`) : new Date(to - days * 864e5);
  return { custom, days, to, from, today: new Date() };
}
const roas = (r: ReportRow) => { const v = roasOf(r); return v == null ? "—" : `${v.toFixed(2)}×`; };

export default async function AdsReport({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("marketing");
  await loadSecrets();
  const sp = await searchParams;
  const { custom, days, to, from, today } = range(sp);
  const includeTest = sp.test === "1";
  const [rep, seo, company, spends, tracked] = await Promise.all([
    marketingReport(from, new Date(to), includeTest), getSetting("seo"), getSetting("company"),
    db.adSpend.findMany({ where: { day: spendDayRange(from, new Date(to)) }, orderBy: [{ day: "desc" }, { createdAt: "desc" }], take: 100 }),
    db.order.count({ where: { paidAt: { gte: from, lt: new Date(to) }, isDemo: false, trafficSource: { not: null }, ...(includeTest ? {} : { isTest: false }) } }),
  ]);
  const t = rep.totals;
  const q = (extra: Record<string, string>) => `/admin/reklam?${new URLSearchParams({ ...(includeTest ? { test: "1" } : {}), ...extra })}`;
  const status: [string, boolean, string][] = [
    ["Sipariş kaynağı (UTM / gclid)", true, "Çerez onayı veren ziyaretçilerde otomatik kaydedilir; gclid yalnızca pazarlama onayıyla"],
    ["Google Ads dönüşüm etiketi", !!(seo.adsId && seo.adsLabel), seo.adsId && seo.adsLabel ? `${seo.adsId}/${seo.adsLabel}` : "SEO yönetimi → Google Ads dönüşüm kimliği ve etiketi bekleniyor"],
    ["Google Ads çevrimdışı dönüşüm dosyası", !!seo.adsOfflineName, seo.adsOfflineName ? `Dönüşüm adı: ${seo.adsOfflineName}${cfg("ADS_EXPORT_TOKEN") ? " · zamanlanmış yükleme bağlantısı açık" : " · zamanlanmış yükleme için Entegrasyon bilgileri ekranında bağlantı anahtarı üretin"}` : "SEO yönetimi → çevrimdışı dönüşüm adı bekleniyor"],
    ["GA4 sunucu taraflı satış", ga4ServerReady(seo.ga4Id), ga4ServerReady(seo.ga4Id) ? "PayTR onayından sonra Measurement Protocol ile gönderilir" : "GA4 kimliği (SEO yönetimi) ve Entegrasyon bilgileri ekranında Measurement Protocol gizli anahtarı bekleniyor"],
    ["Yeni sipariş bildirimi", !!(company.orderNotifyEmail || company.email), company.orderNotifyEmail || company.email || "Yetkiler ve ayarlar → şirket bilgileri → bildirim e-postası bekleniyor"],
  ];
  return (
    <>
      <AdminHeader title="Reklam ve kârlılık" sp={sp} />
      <div className="small" style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 14 }}>
        {RANGES.map((d) => <Link key={d} className={`mini${!custom && d === days ? " primary" : ""}`} href={q({ gun: String(d) })}>Son {d} gün</Link>)}
        <form method="get" action="/admin/reklam" style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {includeTest ? <input type="hidden" name="test" value="1" /> : null}
          <input type="date" name="bas" defaultValue={isoDay(from)} aria-label="Başlangıç" /> – <input type="date" name="bit" defaultValue={isoDay(new Date(to - 1))} aria-label="Bitiş" />
          <button className="mini">Uygula</button>
        </form>
        {includeTest ? <Link href="/admin/reklam">Test siparişlerini hariç tut</Link> : <Link href={`/admin/reklam?test=1`}>Test siparişlerini dahil et</Link>}
      </div>
      <div className="stats">
        <Stat label="Ödenen sipariş" value={`${t.orders} (${tracked} kaynaklı)`} />
        <Stat label="Ciro (KDV dahil, iade düşülmüş)" value={formatTRY(t.revenue)} />
        <Stat label="Reklam harcaması" value={formatTRY(t.adSpend)} />
        <Stat label="ROAS" value={roas(t)} />
        <Stat label="Net gelir (KDV hariç)" value={formatTRY(t.netRevenue)} />
        <Stat label="Ürün maliyeti" value={formatTRY(t.cost)} />
        <Stat label="Kâr (reklam sonrası)" value={formatTRY(profitOf(t))} />
      </div>
      {rep.missingCostLines > 0 ? <div className="admin-flash err" role="note">{rep.missingCostLines} sipariş satırında ürün maliyeti girilmemiş; bu satırların maliyeti 0 sayıldı ve kâr olduğundan yüksek görünür. Maliyeti Ürünler ve stok → ürün → varyant ekranından girin.</div> : null}
      <p className="small muted">Kâr = KDV hariç ürün geliri − ürün maliyeti − reklam harcaması. Kargo, ödeme komisyonu ve paketleme giderleri dahil değildir. Demo kayıtlar her zaman hariçtir.</p>

      <Panel title="Kanallara göre">
        <Table head={["Kanal", "Sipariş", "Ciro", "Reklam harcaması", "ROAS", "Net gelir", "Maliyet", "Kâr"]} rows={rep.channels.map((r) => [
          r.key, r.orders, formatTRY(r.revenue), r.adSpend ? formatTRY(r.adSpend) : "—", roas(r), formatTRY(r.netRevenue), formatTRY(r.cost),
          <Pill key="p" tone={profitOf(r) >= 0 ? "ok" : "bad"}>{formatTRY(profitOf(r))}</Pill>,
        ])} empty="Bu aralıkta ödenmiş sipariş veya harcama yok." />
      </Panel>

      <Panel title="Kaynak / araç / kampanya">
        <Table head={["Kaynak / araç / kampanya", "Sipariş", "Ciro", "Net gelir", "Maliyet"]} rows={rep.campaigns.map((r) => [r.key, r.orders, formatTRY(r.revenue), formatTRY(r.netRevenue), formatTRY(r.cost)])} empty="Bu aralıkta ödenmiş sipariş yok." />
      </Panel>

      <PromoPanel />
      <Panel title="Reklam harcaması">
        <form className="vform" action={addAdSpend}>
          <input type="hidden" name="_back" value="/admin/reklam" />
          <div className="row3">
            <label>Tarih<input type="date" name="day" required defaultValue={isoDay(today)} /></label>
            <label>Kanal<select name="channel" defaultValue="Google Ads">{CHANNELS.filter((c) => c !== "Doğrudan").map((c) => <option key={c}>{c}</option>)}</select></label>
            <label>Tutar (₺, KDV hariç)<input name="amount" inputMode="decimal" required /></label>
          </div>
          <div className="row2">
            <label>Kampanya (isteğe bağlı)<input name="campaign" maxLength={120} /></label>
            <label>Not<input name="note" maxLength={300} /></label>
          </div>
          <p className="hint">Günlük veya dönemlik toplamı girebilirsiniz (ör. ayın ilk günü, aylık Google Ads faturası). Google Ads hesabı bağlandığında bu alan otomatik doldurulabilir; şu an elle giriş yapılır.</p>
          <button className="mini primary">Harcama ekle</button>
        </form>
        <Table head={["Tarih", "Kanal", "Kampanya", "Tutar", "Not", ""]} rows={spends.map((s) => [
          s.day.toISOString().slice(0, 10), s.channel, s.campaign ?? "—", formatTRY(s.amountKurus), s.note ?? "",
          <form key="d" action={deleteAdSpend}><input type="hidden" name="_back" value="/admin/reklam" /><input type="hidden" name="id" value={s.id} /><button className="mini">Sil</button></form>,
        ])} empty="Bu aralıkta harcama kaydı yok." />
      </Panel>

      <Panel title="Dönüşüm takibi durumu" actions={<a className="mini" href="/admin/export/ads-donusumleri">Google Ads dönüşüm dosyası (CSV)</a>}>
        <Table compact head={["Bileşen", "Durum", "Ayrıntı"]} rows={status.map(([n, okk, d]) => [n, <Pill key="s" tone={okk ? "ok" : "bad"}>{okk ? "Hazır" : "Bağlı değil"}</Pill>, d])} />
        <p className="small muted">Çevrimdışı dönüşüm dosyası, PayTR tarafından doğrulanmış ve gclid ile gelen gerçek (test olmayan) siparişleri içerir; değerler iadeler düşülerek gönderilir. Google Ads → Hedefler → Dönüşümler → Yükleme ekranından elle veya zamanlanmış olarak içe aktarılır.</p>
      </Panel>
    </>
  );
}

async function PromoPanel() {
  const [st, promos] = await Promise.all([promoStats(30), getSetting("shopPromos")]);
  return (
    <Panel title="Mağaza kampanya alanları (son 30 gün)" actions={<Link className="mini" href="/admin/vitrin#kampanya-hero">Alanları düzenle</Link>}>
      <Table head={["Alan", "Başlık", "Görüntülenme", "Tıklama", "Tıklama oranı"]} rows={PROMO_KEYS.map((k) => { const s = st[k] ?? { views: 0, clicks: 0 }; return [PROMO_LABEL[k], promos[k].title || "—", String(s.views), String(s.clicks), s.views ? `%${((s.clicks / s.views) * 100).toFixed(1)}` : "—"]; })} />
      <p className="small muted">Görüntülenme, alan ekranda en az yarısı göründüğünde oturum başına bir kez sayılır. Kampanyadan gelen satışlar için bağlantıya UTM ekleyebilirsiniz (ör. /urunler?utm_source=site&amp;utm_campaign=yilbasi).</p>
    </Panel>
  );
}
