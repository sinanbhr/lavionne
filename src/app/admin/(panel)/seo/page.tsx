import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { getSetting } from "@/lib/settings";
import { appEnv, indexingAllowed, siteUrl } from "@/lib/env";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Stat, Table, type SP } from "@/components/admin/ui";
import { addGone, addManualRedirect, deleteGone, deleteRedirect, saveSeoSettings } from "./actions";

const inp = { minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" } as const;
const H = () => <input type="hidden" name="_back" value="/admin/seo" />;

export default async function Seo({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("seo");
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
  const checklist: [string, boolean, string][] = [
    ["Sitemap index yayında (/sitemap.xml)", true, "Ürün, kategori, blog ve sayfa alt haritaları otomatik güncellenir"],
    ["robots.txt", true, indexingAllowed() ? "Üretim: taramaya açık" : "Staging/geliştirme: tüm site Disallow + noindex"],
    ["Search Console doğrulama", !!seo.gscVerification, seo.gscVerification ? "Meta etiket ekleniyor" : "Kod bekleniyor"],
    ["GA4 ölçüm kimliği", !!seo.ga4Id, seo.ga4Id ? "Yalnızca analitik çerez onayıyla yüklenir" : "Kimlik bekleniyor"],
    ["Merchant Center", !!seo.merchantId, "Ürün feed'i: /feeds/merchant.xml"],
    ["Google Ads dönüşümü", !!(seo.adsId && seo.adsLabel), seo.adsId && seo.adsLabel ? "Pazarlama çerez onayıyla, ödeme onayından sonra" : "Dönüşüm kimliği ve etiketi bekleniyor"],
    ["Search Console OAuth / Search Analytics API", false, "Google hesabı ve OAuth onayı bekleniyor (tıklama, gösterim, CTR, ortalama sıra)"],
    ["Üretim alan adı ve HTTPS", env === "production", siteUrl()],
    ["Ürün görsellerinde alt metin", missingAlt === 0, missingAlt ? `${missingAlt} görselde eksik` : "Tamam"],
  ];
  return (
    <>
      <AdminHeader title="SEO yönetimi" sp={sp} desc={`Ortam: ${env}. ${indexingAllowed() ? "Site indekslemeye açık." : "Bu ortam arama motorlarına kapalı (noindex + robots Disallow)."}`} />
      <div className="stats"><Stat label="İndekslenebilir ürün" value={products.filter((p) => !p.noindex).length} /><Stat label="Yayındaki yazı" value={posts.length} /><Stat label="Aktif 301" value={redirects.length} /><Stat label="SEO uyarısı" value={issues.length} /></div>
      <Panel title="Yayına hazırlık kontrol listesi">
        <Table head={["Kontrol", "Durum", "Not"]} rows={checklist.map(([k, ok, n]) => [k, <Pill key="s" tone={ok ? "ok" : "bad"}>{ok ? "Hazır" : "Eksik"}</Pill>, n])} />
      </Panel>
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
          <div className="row3">
            <label>Search Console doğrulama (meta content)<input name="gscVerification" defaultValue={seo.gscVerification} /></label>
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
