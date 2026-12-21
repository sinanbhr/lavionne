import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { formatTRY } from "@/lib/money";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { AUDIENCES, CAMPAIGN_STATUS, audienceCount, campaignStats } from "@/lib/services/newsletter";
import { publishedWhere } from "@/lib/services/catalog";
import { cancelSchedule, deleteCampaign, duplicateCampaign, saveCampaign, sendCampaign, testCampaign } from "../../actions";

const tr = (d: Date) => d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const pct = (a: number, b: number) => (b ? `%${Math.round((a / b) * 100)}` : "—");
const D_LABEL: Record<string, string> = { QUEUED: "Sırada", SENT: "Gönderildi", FAILED: "Gönderilemedi", SKIPPED: "Atlandı" };

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  const { staff } = await requireStaffPage("marketing");
  const { id } = await params;
  const sp = await searchParams;
  const isNew = id === "yeni";
  const c = isNew ? null : await db.newsletterCampaign.findUnique({ where: { id } });
  if (!isNew && !c) notFound();
  const back = isNew ? "/admin/bulten/kampanya/yeni" : `/admin/bulten/kampanya/${id}`;

  // Gönderilmiş / gönderilen kampanya: rapor görünümü
  if (c && ["SENDING", "SENT", "CANCELLED"].includes(c.status)) {
    const [st, failed, recent] = await Promise.all([
      campaignStats(c.id),
      db.newsletterDelivery.findMany({ where: { campaignId: c.id, status: "FAILED" }, take: 20 }),
      db.newsletterDelivery.findMany({ where: { campaignId: c.id, clickedAt: { not: null } }, orderBy: { clickedAt: "desc" }, take: 10 }),
    ]);
    const done = c.sentCount + c.failedCount + st.skipped;
    return (
      <>
        <AdminHeader title={c.name} sp={sp} desc={`${CAMPAIGN_STATUS[c.status]} · ${AUDIENCES[c.audience]?.label} · Konu: ${c.subject}`} />
        <div className="btnrow" style={{ marginTop: 10 }}>
          <Link className="mini" href="/admin/bulten">← Kampanyalar</Link>
          <a className="mini" href={`/admin/bulten-onizleme?id=${c.id}`} target="_blank" rel="noopener">E-postayı görüntüle ↗︎</a>
          <form action={duplicateCampaign}><input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={c.id} /><button className="mini">Kopyala ve yeniden kullan</button></form>
          {c.status === "SENDING" ? <Link className="mini" href={back}>↻ İlerlemeyi yenile</Link> : null}
        </div>
        {c.status === "SENDING" ? (
          <div className="lv-progress" role="progressbar" aria-valuenow={done} aria-valuemax={c.recipients}><i style={{ width: `${c.recipients ? (done / c.recipients) * 100 : 0}%` }} /><span>{done} / {c.recipients} işlendi</span></div>
        ) : null}
        <div className="x-kpis" style={{ marginTop: 16 }}>
          <div className="x-kpi"><span className="x-kpi-label">Alıcı</span><strong className="x-kpi-value">{c.recipients}</strong><span className="x-kpi-hint">{c.startedAt ? `Başlangıç ${tr(c.startedAt)}` : ""}</span></div>
          <div className="x-kpi"><span className="x-kpi-label">Gönderildi</span><strong className="x-kpi-value">{c.sentCount}</strong><span className="x-kpi-hint">{c.failedCount ? `${c.failedCount} başarısız` : "Hata yok"}{st.skipped ? ` · ${st.skipped} atlandı (ayrılan abone veya e-posta ayarı yok)` : ""}</span></div>
          <div className="x-kpi"><span className="x-kpi-label">Açılma oranı</span><strong className="x-kpi-value">{pct(st.opens, c.sentCount)}</strong><span className="x-kpi-hint">{st.opens} kişi açtı</span></div>
          <div className="x-kpi"><span className="x-kpi-label">Tıklama oranı</span><strong className="x-kpi-value">{pct(st.clicks, c.sentCount)}</strong><span className="x-kpi-hint">{st.clicks} kişi siteye geldi</span></div>
        </div>
        <p className="small muted" style={{ marginTop: 8 }}>Açılma sayısı yaklaşıktır: bazı e-posta uygulamaları görselleri engeller veya önceden yükler. Tıklama daha güvenilir ölçüdür. Bağlantılara utm_source=bulten eklenir; satışları Reklam ve kârlılık ekranında “bulten” kaynağında görürsünüz.</p>
        {failed.length ? <Panel title="Gönderilemeyenler"><Table head={["E-posta", "Neden"]} rows={failed.map((d) => [d.email, <small key="e">{d.error}</small>])} /></Panel> : null}
        <Panel title="Son tıklayanlar">{recent.length ? <Table head={["E-posta", "Tıklama", "İlk tıklama"]} rows={recent.map((d) => [d.email, d.clicks, tr(d.clickedAt!)])} /> : <p className="muted">Henüz tıklama yok.</p>}</Panel>
        <Panel title="E-posta"><iframe className="lv-mailframe" src={`/admin/bulten-onizleme?id=${c.id}`} title="Kampanya e-postası" /></Panel>
      </>
    );
  }

  const [products, counts] = await Promise.all([
    db.product.findMany({ where: publishedWhere(), orderBy: [{ featured: "desc" }, { featuredOrder: "asc" }, { createdAt: "desc" }], take: 60, include: { images: { orderBy: { sortOrder: "asc" }, take: 1, include: { media: true } }, variants: { where: { active: true }, orderBy: { sortOrder: "asc" }, take: 1 } } }),
    Promise.all(Object.keys(AUDIENCES).map(async (k) => [k, await audienceCount(k)] as const)),
  ]);
  const count = Object.fromEntries(counts);
  const v = c ?? { name: "", subject: "", preheader: "", eyebrow: "THE LAVIONNE LETTER", heading: "", body: "", heroUrl: "", productIds: [] as string[], ctaLabel: "Koleksiyonu keşfet", ctaUrl: "/urunler", audience: "ALL" };
  const heroes = products.filter((p) => p.images[0]).map((p) => ({ url: p.images[0]!.media.url, name: p.name }));
  const scheduled = c?.status === "SCHEDULED";

  return (
    <>
      <AdminHeader title={isNew ? "Yeni kampanya" : c!.name} sp={sp} desc={isNew ? "Önce içeriği yazıp kaydedin; sağda kurumsal tasarımla önizlemesi çıkar. Sonra kendinize test gönderip yayınlayın." : `${CAMPAIGN_STATUS[c!.status]}${scheduled && c!.scheduledAt ? ` · ${tr(c!.scheduledAt)}` : ""}`} />
      <div className="btnrow" style={{ marginTop: 10 }}><Link className="mini" href="/admin/bulten">← Kampanyalar</Link></div>
      <ol className="lv-steps-mini" aria-label="Adımlar">
        <li className={isNew ? "on" : "done"}>1 · İçerik</li><li className={!isNew ? "on" : ""}>2 · Önizleme ve test</li><li className={scheduled ? "done" : ""}>3 · Gönder / zamanla</li>
      </ol>
      <div className="lv-composer">
        <form action={saveCampaign} className="vform lv-compose-form">
          <input type="hidden" name="_back" value={back} />
          {c ? <input type="hidden" name="id" value={c.id} /> : null}
          <section className="panel vpanel">
            <h3>İçerik</h3>
            <label>Kampanya adı (yalnızca panelde görünür)<input name="name" required defaultValue={v.name} placeholder="Örn. Aralık yeni koleksiyon" /></label>
            <label>E-posta konusu<input name="subject" required maxLength={150} defaultValue={v.subject} placeholder="Örn. Kış koleksiyonu geldi ✦" /></label>
            <label>Önizleme metni (gelen kutusunda konunun yanında görünür)<input name="preheader" maxLength={140} defaultValue={v.preheader ?? ""} placeholder="Örn. El yapımı mumlar ve heykelsi objeler, sınırlı sayıda." /></label>
            <div className="row2">
              <label>Üst etiket<input name="eyebrow" defaultValue={v.eyebrow} /></label>
              <label>Başlık <small className="muted">[[ ]] içi italik vurgu</small><input name="heading" required defaultValue={v.heading} placeholder="Yeni koleksiyon [[notları.]]" /></label>
            </div>
            <label>Metin (paragrafları boş satırla ayırın)<textarea name="body" required rows={6} defaultValue={v.body} placeholder="Merhaba, bu ay atölyemizden çıkan yeni parçaları sizinle paylaşmak istedik…" /></label>
            <label>Kapak görseli<select name="heroUrl" defaultValue={v.heroUrl ?? ""}><option value="">Kapak görseli yok</option>{heroes.map((h) => <option key={h.url} value={h.url}>{h.name}</option>)}</select></label>
          </section>
          <section className="panel vpanel">
            <h3>Ürün seçkisi <small className="muted">(en fazla 6)</small></h3>
            <div className="lv-pickgrid">
              {products.map((p) => (
                <label key={p.id} className="lv-pick">
                  <input type="checkbox" name="productIds" value={p.id} defaultChecked={v.productIds.includes(p.id)} />
                  {p.images[0] ? <img src={p.images[0].media.url} alt="" /> : <span className="ph" />}
                  <span>{p.name}<small>{p.variants[0] ? formatTRY(p.variants[0].salePriceKurus ?? p.variants[0].priceKurus) : ""}</small></span>
                </label>
              ))}
            </div>
            <div className="row2" style={{ marginTop: 12 }}>
              <label>Düğme yazısı<input name="ctaLabel" defaultValue={v.ctaLabel ?? ""} /></label>
              <label>Düğme bağlantısı<input name="ctaUrl" defaultValue={v.ctaUrl ?? ""} placeholder="/urunler" /></label>
            </div>
          </section>
          <section className="panel vpanel">
            <h3>Hedef kitle</h3>
            <div className="lv-audience">
              {Object.entries(AUDIENCES).map(([k, a]) => (
                <label key={k}><input type="radio" name="audience" value={k} defaultChecked={v.audience === k} /><span><strong>{a.label}</strong> <em>{count[k]} kişi</em><small>{a.hint}</small></span></label>
              ))}
            </div>
          </section>
          <div className="lv-sticky-save"><button className="btn">{isNew ? "Taslağı oluştur ve önizle" : "Değişiklikleri kaydet"}</button></div>
        </form>

        <aside className="lv-compose-side">
          {c ? (
            <>
              <section className="panel vpanel">
                <div className="phead"><h3>Önizleme</h3><a className="mini" href={`/admin/bulten-onizleme?id=${c.id}`} target="_blank" rel="noopener">Tam ekran ↗︎</a></div>
                <iframe className="lv-mailframe" src={`/admin/bulten-onizleme?id=${c.id}&v=${c.updatedAt.getTime()}`} title="Kampanya önizlemesi" />
              </section>
              <section className="panel vpanel">
                <h3>Test gönder</h3>
                <form action={testCampaign} className="lv-inline">
                  <input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={c.id} />
                  <input name="to" type="email" required defaultValue={staff.email} aria-label="Test e-posta adresi" />
                  <button className="mini">Test gönder</button>
                </form>
                <p className="small muted">Konu başına [TEST] eklenir, abonelere gitmez.</p>
              </section>
              <section className="panel vpanel lv-sendbox">
                <h3>Gönder</h3>
                {scheduled ? (
                  <>
                    <p>Bu kampanya <strong>{tr(c.scheduledAt!)}</strong> tarihinde <strong>{AUDIENCES[c.audience]?.label.toLowerCase()}</strong> grubuna ({count[c.audience]} kişi) gönderilecek.</p>
                    <form action={cancelSchedule}><input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={c.id} /><button className="mini">Zamanlamayı iptal et</button></form>
                  </>
                ) : (
                  <form action={sendCampaign} className="vform">
                    <input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={c.id} />
                    <p className="small">Alıcı: <strong>{AUDIENCES[c.audience]?.label}</strong> · <strong>{count[c.audience]} kişi</strong>. Kaydedilmemiş değişiklikler gönderilmez.</p>
                    <label>Zamanla (boş bırakırsanız hemen gider)<input type="datetime-local" name="scheduledAt" /></label>
                    <label className="check"><input type="checkbox" name="onay" required /> <span>Alıcıların ticari ileti onayı olduğunu (çift onaylı abonelik) ve İYS yükümlülüğünü biliyorum.</span></label>
                    <button className="btn" disabled={!count[c.audience]}>Gönder / zamanla</button>
                  </form>
                )}
              </section>
              <form action={deleteCampaign}><input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={c.id} /><button className="mini danger">Taslağı sil</button></form>
            </>
          ) : (
            <section className="panel vpanel"><h3>Önizleme</h3><div className="empty">Taslağı oluşturunca e-postanın kurumsal tasarımla nasıl görüneceği burada çıkar.</div></section>
          )}
        </aside>
      </div>
    </>
  );
}
