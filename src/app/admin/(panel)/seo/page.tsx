import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { getSetting } from "@/lib/settings";
import { appEnv, indexingAllowed, siteUrl } from "@/lib/env";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Stat, Table, type SP } from "@/components/admin/ui";
import { addGone, addManualRedirect, declareGscVerified, deleteGone, deleteRedirect, disconnectGsc, recheckGsc, saveSeoSettings } from "./actions";
import { PERM_LABEL, gscConfigured, gscConnected, gscStatus, redirectUri } from "@/lib/integrations/search-console";

const inp = { minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" } as const;
const H = () => <input type="hidden" name="_back" value="/admin/seo" />;

export default async function Seo({ searchParams }: { searchParams: SP }) {
  const { staff } = await requireStaffPage("seo");
  const sp = await searchParams;
  const [seo, products, cats, posts, redirects, gone, missingAlt] = await Promise.all([
    getSetting("seo"),
    db.product.findMany({ where: { status: "PUBLISHED" }, select: { id: true, name: true, slug: true, seoTitle: true, seoDesc: true, shortDesc: true, noindex: true, _count: { select: { images: true } } } }),
    db.category.findMany({ where: { archivedAt: null, active: true }, select: { id: true, name: true, slug: true, seoDesc: true, description: true } }),
    db.blogPost.findMany({ where: { status: "PUBLISHED" }, select: { id: true, title: true, slug: true, seoDesc: true, excerpt: true, coverId: true } }),
    db.redirect.findMany({ orderBy: { createdAt: "desc" }, take: 200 }),
    db.goneUrl.findMany({ orderBy: { createdAt: "desc" } }),
    db.productImage.count({ where: { alt: "" } }),
  ]);
  type Issue = { where: string; url: string; issue: string; edit: string };
  const issues: Issue[] = [];
  for (const p of products) {
    const t = p.seoTitle || p.name;
    const d = p.seoDesc || p.shortDesc || "";
    if (!d) issues.push({ where: `Ürün: ${p.name}`, url: `/urun/${p.slug}`, issue: "Meta açıklama yok", edit: `/admin/urunler/${p.id}` });
    else if (d.length < 70 || d.length > 170) issues.push({ where: `Ürün: ${p.name}`, url: `/urun/${p.slug}`, issue: `Meta açıklama ${d.length} karakter (önerilen 120–160)`, edit: `/admin/urunler/${p.id}` });
    if (t.length > 60) issues.push({ where: `Ürün: ${p.name}`, url: `/urun/${p.slug}`, issue: `Başlık ${t.length} karakter (önerilen ≤ 60)`, edit: `/admin/urunler/${p.id}` });
    if (!p._count.images) issues.push({ where: `Ürün: ${p.name}`, url: `/urun/${p.slug}`, issue: "Görsel yok", edit: `/admin/urunler/${p.id}` });
    if (p.noindex) issues.push({ where: `Ürün: ${p.name}`, url: `/urun/${p.slug}`, issue: "noindex açık (bilinçli değilse kapatın)", edit: `/admin/urunler/${p.id}` });
  }
  for (const c of cats) if (!c.seoDesc && !c.description) issues.push({ where: `Kategori: ${c.name}`, url: `/koleksiyonlar/${c.slug}`, issue: "Açıklama yok (ince içerik)", edit: `/admin/kategoriler?duzenle=${c.id}` });
  for (const b of posts) {
    if (!b.seoDesc && !b.excerpt) issues.push({ where: `Yazı: ${b.title}`, url: `/blog/${b.slug}`, issue: "Meta açıklama yok", edit: `/admin/blog/${b.id}` });
    if (!b.coverId) issues.push({ where: `Yazı: ${b.title}`, url: `/blog/${b.slug}`, issue: "Kapak görseli yok (paylaşım görseli)", edit: `/admin/blog/${b.id}` });
  }
  const titles = new Map<string, number>();
  for (const p of products) { const t = p.seoTitle || p.name; titles.set(t, (titles.get(t) ?? 0) + 1); }
  for (const [t, n] of titles) if (n > 1) issues.push({ where: "Ürünler", url: "", issue: `Aynı başlık ${n} sayfada: “${t}”`, edit: "/admin/urunler" });

  const env = appEnv();
  const [gConfigured, gConnected] = await Promise.all([gscConfigured(), gscConnected()]);
  const g = gscStatus(seo, gConnected);
  const prop = seo.gscProperty || "sc-domain:lavionne.com";
  const tr = (iso: string) => new Date(iso).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "medium", timeStyle: "short" });
  const checklist: [string, boolean, string][] = [
    ["Sitemap index yayında (/sitemap.xml)", true, "Ürün, kategori, blog ve sayfa alt haritaları otomatik güncellenir"],
    ["robots.txt", true, indexingAllowed() ? "Üretim: taramaya açık" : "Staging/geliştirme: tüm site Disallow + noindex"],
    ["Search Console doğrulama", g.tone === "ok" || g.tone === "info", `${g.label} · ${g.detail}`],
    ["GA4 ölçüm kimliği", !!seo.ga4Id, seo.ga4Id ? "Yalnızca analitik çerez onayıyla yüklenir" : "Kimlik bekleniyor"],
    ["Merchant Center", !!seo.merchantId, "Ürün feed'i: /feeds/merchant.xml"],
    ["Google Ads dönüşümü", !!(seo.adsId && seo.adsLabel), seo.adsId && seo.adsLabel ? "Pazarlama çerez onayıyla, ödeme onayından sonra" : "Dönüşüm kimliği ve etiketi bekleniyor"],
    ["Search Console OAuth bağlantısı", gConnected, gConnected ? (seo.gscApi ? `Son kontrol ${tr(seo.gscApi.at)}` : "Bağlı") : gConfigured ? "İstemci bilgileri girildi; “Google ile bağlan” bekleniyor" : "OAuth istemci bilgileri bekleniyor"],
    ["Üretim alan adı ve HTTPS", env === "production", siteUrl()],
    ["Ürün görsellerinde alt metin", missingAlt === 0, missingAlt ? `${missingAlt} görselde eksik` : "Tamam"],
  ];
  return (
    <>
      <AdminHeader title="SEO yönetimi" sp={sp} desc={`Ortam: ${env}. ${indexingAllowed() ? "Site indekslemeye açık." : "Bu ortam arama motorlarına kapalı (noindex + robots Disallow)."}`} />
      <div className="stats"><Stat label="İndekslenebilir ürün" value={products.filter((p) => !p.noindex).length} /><Stat label="Yayındaki yazı" value={posts.length} /><Stat label="Aktif 301" value={redirects.length} /><Stat label="SEO uyarısı" value={issues.length} /></div>
      <Panel title="Yayına hazırlık kontrol listesi">
        <Table compact head={["Kontrol", "Durum", "Not"]} rows={checklist.map(([k, ok, n]) => [k, k === "Search Console doğrulama"
          ? <Pill key="s" tone={g.tone === "ok" ? "ok" : g.tone === "bad" ? "bad" : undefined}>{g.tone === "ok" ? "Doğrulandı (API)" : g.tone === "info" ? "Bildirildi" : g.tone === "warn" ? "Kontrol edin" : "Eksik"}</Pill>
          : <Pill key="s" tone={ok ? "ok" : "bad"}>{ok ? "Hazır" : "Eksik"}</Pill>, n])} />
      </Panel>
      <section id="search-console" className="panel vpanel lv-gsc">
        <div className="phead"><h3>Google Search Console</h3></div>
        <div className={`lv-gsc-status ${g.tone}`}>
          <strong>{g.label}</strong>
          <span>{g.detail}</span>
          <small>{g.source === "api" ? "Kaynak: Search Console API (Google'ın bildirdiği durum)" : g.source === "manual" ? `Kaynak: elle bildirim · ${seo.gscManual!.by} · ${tr(seo.gscManual!.at)}` : g.source === "meta" ? "Kaynak: sitede yayınlanan meta etiketi" : "Kaynak: henüz yok"}</small>
        </div>
        <div className="lv-gsc-grid">
          <div>
            <h4>1 · Doğrulama yöntemi</h4>
            <p className="small muted">Alan adı mülkü (<code>sc-domain:</code>) DNS kaydı (TXT veya CNAME) ile doğrulanır; HTML meta kodu gerekmez. Meta etiketi yalnızca URL önekli mülkler için gerekir.</p>
            <form className="vform" action={saveSeoSettings}>
              <H />
              {/* Diğer SEO alanları korunur */}
              <input type="hidden" name="titleTemplate" value={seo.titleTemplate} /><input type="hidden" name="defaultTitle" value={seo.defaultTitle} /><input type="hidden" name="defaultDesc" value={seo.defaultDesc} />
              <input type="hidden" name="ga4Id" value={seo.ga4Id} /><input type="hidden" name="gtmId" value={seo.gtmId} /><input type="hidden" name="merchantId" value={seo.merchantId} /><input type="hidden" name="metaPixelId" value={seo.metaPixelId} />
              <input type="hidden" name="adsId" value={seo.adsId} /><input type="hidden" name="adsLabel" value={seo.adsLabel} /><input type="hidden" name="adsOfflineName" value={seo.adsOfflineName} />
              <label>Mülk<input name="gscProperty" defaultValue={prop} placeholder="sc-domain:lavionne.com" /></label>
              <div className="lv-radio">
                <label><input type="radio" name="gscMethod" value="dns" defaultChecked={seo.gscMethod !== "meta"} /> DNS / CNAME (alan adı mülkü)</label>
                <label><input type="radio" name="gscMethod" value="meta" defaultChecked={seo.gscMethod === "meta"} /> HTML meta etiketi</label>
              </div>
              <label>Meta content <small className="muted">(isteğe bağlı; yalnızca HTML meta yönteminde)</small><input name="gscVerification" defaultValue={seo.gscVerification} placeholder="Boş bırakılabilir" /></label>
              <button className="mini primary">Kaydet</button>
            </form>
          </div>
          <div>
            <h4>2 · Durumu doğrula</h4>
            <p className="small muted"><strong>API ile teyit</strong> kesin sonuçtur: Google, bağlanan hesabın bu mülkte hangi yetkiye sahip olduğunu söyler. <strong>Elle bildirim</strong> sadece sizin beyanınızdır ve ayrıca gösterilir.</p>
            {gConnected ? (
              <>
                {seo.gscApi ? (
                  <ul className="lv-gsc-facts">
                    <li><span>Son kontrol</span><b>{tr(seo.gscApi.at)}</b></li>
                    <li><span>Sonuç</span><b>{seo.gscApi.ok ? (seo.gscApi.found ? "Mülk bulundu" : "Mülk bulunamadı") : `Hata: ${seo.gscApi.error}`}</b></li>
                    {seo.gscApi.found ? <li><span>Yetki</span><b>{PERM_LABEL[seo.gscApi.permission ?? ""] ?? seo.gscApi.permission}</b></li> : null}
                    {seo.gscApi.ok && !seo.gscApi.found && seo.gscApi.sites.length ? <li><span>Hesaptaki mülkler</span><b>{seo.gscApi.sites.slice(0, 5).join(", ")}</b></li> : null}
                  </ul>
                ) : <p className="small">Henüz kontrol yapılmadı.</p>}
                <div className="btnrow">
                  <form action={recheckGsc}><H /><button className="mini primary">API ile şimdi kontrol et</button></form>
                  {staff.role === "OWNER" ? <form action={disconnectGsc}><H /><button className="mini">Bağlantıyı kaldır</button></form> : null}
                </div>
              </>
            ) : (
              <>
                {gConfigured
                  ? <a className="mini primary" href="/admin/seo/google/baglan">Google ile bağlan</a>
                  : <p className="small">Önce <a href="/admin/yetkiler/entegrasyonlar#gsc">Entegrasyon bilgileri → Google Search Console</a> alanlarına OAuth istemci kimliğini girin. Yönlendirme adresi: <code>{redirectUri()}</code></p>}
                <p className="small muted" style={{ marginTop: 8 }}>Bağlantı salt okunurdur (webmasters.readonly); sitede hiçbir değişiklik yapamaz.</p>
              </>
            )}
            <div className="lv-gsc-manual">
              {seo.gscManual ? (
                <form action={declareGscVerified}><H /><input type="hidden" name="op" value="geri" /><span className="small">Elle bildirildi: {seo.gscManual.method === "meta" ? "HTML meta" : "DNS/CNAME"} · {tr(seo.gscManual.at)}</span> <button className="mini">Bildirimi geri al</button></form>
              ) : (
                <form action={declareGscVerified} className="btnrow"><H /><input type="hidden" name="method" value={seo.gscMethod || "dns"} /><button className="mini">Doğrulandı olarak elle bildir</button><span className="small muted">Search Console’da “Sahiplik doğrulandı” gördüyseniz</span></form>
              )}
            </div>
          </div>
        </div>
      </section>
      <Panel title="İçerik sağlığı">
        <Table head={["Sayfa", "Sorun", ""]} rows={issues.slice(0, 100).map((i) => [<span key="w">{i.where}<br /><small>{i.url}</small></span>, i.issue, <a key="e" className="mini" href={i.edit}>Düzelt</a>])} empty="Sorun bulunmadı." />
      </Panel>
      <Panel title="Genel SEO ve Google ayarları">
        <form className="vform" action={saveSeoSettings}>
          <H />
          <div className="row2">
            <label>Başlık şablonu<input name="titleTemplate" defaultValue={seo.titleTemplate} /></label>
            <label>Ana sayfa başlığı<input name="defaultTitle" defaultValue={seo.defaultTitle} maxLength={70} /></label>
          </div>
          <label>Ana sayfa meta açıklaması<textarea name="defaultDesc" defaultValue={seo.defaultDesc} maxLength={170} /></label>
          <div className="row2">
            <input type="hidden" name="gscVerification" value={seo.gscVerification} /><input type="hidden" name="gscMethod" value={seo.gscMethod} /><input type="hidden" name="gscProperty" value={prop} />
            <label>GA4 ölçüm kimliği<input name="ga4Id" defaultValue={seo.ga4Id} placeholder="G-XXXXXXX" /></label>
            <label>Google Tag Manager<input name="gtmId" defaultValue={seo.gtmId} placeholder="GTM-XXXXXX" /></label>
          </div>
          <div className="row2">
            <label>Merchant Center kimliği<input name="merchantId" defaultValue={seo.merchantId} /></label>
            <label>Meta Pixel kimliği<input name="metaPixelId" defaultValue={seo.metaPixelId} /></label>
          </div>
          <div className="row3">
            <label>Google Ads dönüşüm kimliği<input name="adsId" defaultValue={seo.adsId} placeholder="AW-123456789" /></label>
            <label>Google Ads satın alma dönüşüm etiketi<input name="adsLabel" defaultValue={seo.adsLabel} placeholder="AbC-D_efG1hIjk" /></label>
            <label>Google Ads çevrimdışı dönüşüm adı<input name="adsOfflineName" defaultValue={seo.adsOfflineName} placeholder="Doğrulanmış satış" /></label>
          </div>
          <p className="hint">Bu kimlikler gizli değildir; API anahtarları Yetkiler ve ayarlar → Entegrasyon bilgileri ekranından şifreli olarak girilir.</p>
          <button className="mini primary">Kaydet</button>
        </form>
      </Panel>
      <Panel title="301 yönlendirmeler">
        <form className="btnrow" action={addManualRedirect} style={{ marginBottom: 12 }}>
          <H />
          <input name="from" placeholder="/eski-adres" aria-label="Eski adres" style={{ ...inp, flex: 1 }} required />
          <input name="to" placeholder="/yeni-adres" aria-label="Yeni adres" style={{ ...inp, flex: 1 }} required />
          <button className="mini primary">301 ekle</button>
        </form>
        <Table head={["Eski adres", "Yeni adres", "Kaynak", "Kullanım", ""]} rows={redirects.map((r) => [r.fromPath, r.toPath, r.auto ? "Otomatik (slug)" : "Manuel", r.hits,
          <form key="d" action={deleteRedirect}><H /><input type="hidden" name="id" value={r.id} /><button className="mini">Sil</button></form>])} />
      </Panel>
      <Panel title="Kalıcı olarak kaldırılan URL'ler (410)">
        <form className="btnrow" action={addGone} style={{ marginBottom: 12 }}>
          <H /><input name="path" placeholder="/urun/kaldirilan-urun" aria-label="Kaldırılan adres" style={{ ...inp, flex: 1 }} required /><button className="mini">410 olarak işaretle</button>
        </form>
        <Table head={["Adres", "Tarih", ""]} rows={gone.map((g) => [g.path, g.createdAt.toLocaleDateString("tr-TR"), <form key="d" action={deleteGone}><H /><input type="hidden" name="id" value={g.id} /><button className="mini">Kaldır</button></form>])} empty="Kayıt yok." />
      </Panel>
    </>
  );
}
