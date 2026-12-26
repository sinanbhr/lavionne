import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { bestSellers } from "@/lib/services/catalog";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { saveFeatured, savePromo, saveHome } from "./actions";
import { getSetting } from "@/lib/settings";
import { PROMO_KEYS, PROMO_LABEL, type Promo } from "@/lib/promos";
import { promoStats } from "@/lib/services/promos";
import { toTrInput } from "@/lib/tr-time";
import { ImageField } from "@/components/admin/ImageField";
import { heroTexts } from "@/lib/home-hero";

const nowMs = () => Date.now();
const PROMO_HELP = { hero: "Başlığın altında, ürünlerden önce büyük kampanya alanı. Yalnızca ilk sayfada görünür.", card: "Ürün ızgarasında, seçtiğiniz üründen sonra bir ürün kutusu büyüklüğünde kart. Mobilde tam genişlik.", duo1: "Ürünlerin altında küçük tanıtım kutusu (sol). Hediye paketi, üyelik gibi sürekli mesajlar için.", duo2: "Ürünlerin altında küçük tanıtım kutusu (sağ)." };
function promoState(p: Promo) {
  const t = nowMs();
  if (!p.active) return { label: "Kapalı", tone: undefined };
  if (p.endsAt && new Date(p.endsAt).getTime() <= t) return { label: "Süresi doldu", tone: "bad" as const };
  if (p.startsAt && new Date(p.startsAt).getTime() > t) return { label: "Planlı", tone: undefined };
  return { label: "Yayında", tone: "ok" as const };
}

export default async function Showcase({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("catalog");
  const sp = await searchParams;
  const home = (await db.homeSettings.findUnique({ where: { id: 1 } })) ?? { featuredTitle: "Öne çıkanlar.", showBest: true, bestDays: 30 };
  const products = await db.product.findMany({ where: { status: "PUBLISHED", archivedAt: null }, orderBy: [{ featured: "desc" }, { featuredOrder: "asc" }, { name: "asc" }], include: { images: { take: 1, orderBy: { sortOrder: "asc" }, include: { media: true } } } });
  const best = await bestSellers(home.bestDays, 8);
  const hero = heroTexts("blocks" in home ? home.blocks : null);
  const [promos, stats, cats] = await Promise.all([getSetting("shopPromos"), promoStats(30), db.category.findMany({ where: { active: true, archivedAt: null }, orderBy: { sortOrder: "asc" }, select: { slug: true, name: true } })]);
  return (
    <>
      <AdminHeader title="Vitrin ve kampanyalar" sp={sp} desc="Mağaza kampanya alanları, öne çıkan ürünler ve çok satanlar. Çok satanlar teslim edilmiş siparişlerden (iadeler düşülerek) otomatik hesaplanır." />
      <Panel title="Bölüm ayarları">
        <form className="vform" action={saveHome}>
          <input type="hidden" name="_back" value="/admin/vitrin" />
          <div className="row3">
            <label>Öne çıkanlar başlığı<input name="featuredTitle" defaultValue={home.featuredTitle} /></label>
            <label>Çok satanlar dönemi<select name="bestDays" defaultValue={home.bestDays}><option value={7}>Son 7 gün</option><option value={30}>Son 30 gün</option><option value={90}>Son 90 gün</option><option value={365}>Son 365 gün</option></select></label>
            <label className="check" style={{ alignSelf: "end" }}><input type="checkbox" name="showBest" defaultChecked={home.showBest} /> Çok satanlar bölümünü göster</label>
          </div>
          <div className="row3">
            <label>Ana görsel üst yazısı<input name="heroEyebrow" maxLength={60} defaultValue={hero.eyebrow} /></label>
            <label>Görsel üzerindeki etiket<input name="heroTag" maxLength={60} defaultValue={hero.tag} /></label>
            <label className="check" style={{ alignSelf: "end" }}><input type="checkbox" name="heroTagShow" defaultChecked={hero.tagShow} /> Görsel etiketini göster</label>
          </div>
          <button className="mini primary">Kaydet</button>
        </form>
      </Panel>
      <Panel title="Mağaza kampanya alanları">
        <p className="small muted">Tüm ürünler ve kategori sayfalarındaki kampanya alanları. Tasarım sabittir; yalnızca içerik, görsel ve tarih değişir. Tıklamalar ve görüntülenmeler son 30 gün için sayılır.</p>
        {PROMO_KEYS.map((k) => {
          const p = promos[k]; const st = promoState(p); const s = stats[k] ?? { views: 0, clicks: 0 };
          return (
            <details key={k} className="lv-adv lv-promo-admin" id={`kampanya-${k}`}>
              <summary><strong>{PROMO_LABEL[k]}</strong> <Pill tone={st.tone}>{st.label}</Pill> <small className="muted">{p.title || "Başlık yok"} · {s.views} görüntülenme · {s.clicks} tıklama{s.views ? ` · %${((s.clicks / s.views) * 100).toFixed(1)}` : ""}</small></summary>
              <p className="small muted">{PROMO_HELP[k]}</p>
              <form className="vform" action={savePromo} encType="multipart/form-data">
                <input type="hidden" name="_back" value={`/admin/vitrin#kampanya-${k}`} /><input type="hidden" name="key" value={k} />
                <div className="lv-togglerow"><span><b>Yayında</b><br /><small>Tarih girerseniz yalnızca o aralıkta görünür; süre dolunca kendiliğinden kalkar.</small></span><label className="lv-switch"><input type="checkbox" name="active" role="switch" defaultChecked={p.active} /></label></div>
                <div className="row2"><label>Etiket<input name="tag" defaultValue={p.tag} maxLength={40} placeholder="YILBAŞI KAMPANYASI" /></label><label>Buton yazısı<input name="button" defaultValue={p.button} maxLength={30} /></label></div>
                <div className="row2"><label>Başlık<input name="title" defaultValue={p.title} maxLength={80} /></label><label>Başlık devamı (italik, renkli)<input name="titleEm" defaultValue={p.titleEm} maxLength={80} /></label></div>
                <label>Açıklama<textarea name="text" defaultValue={p.text} maxLength={240} /></label>
                <label>Bağlantı<input name="href" defaultValue={p.href} placeholder="/koleksiyonlar/isik-mum veya https://..." /><small>Site içi yol veya https adresi. Tıklamalar sayılarak buraya yönlendirilir.</small></label>
                <div className="row2">
                  <ImageField label="Görsel (masaüstü)" name="image" current={p.image} hint={k === "hero" ? "Önerilen 1200×900 px" : k === "card" ? "Önerilen 900×1100 px, dikey" : "Önerilen 400×400 px, kare"} />
                  <ImageField label="Mobil görsel (isteğe bağlı)" name="imageMobile" current={p.imageMobile} hint="Boşsa masaüstü görseli kullanılır" />
                </div>
                {p.imageMobile ? <label className="check"><input type="checkbox" name="clearMobile" /> Mobil görseli kaldır</label> : null}
                <div className="row2"><label>Başlangıç (boşsa hemen)<input type="datetime-local" name="startsAt" defaultValue={toTrInput(p.startsAt)} /></label><label>Bitiş (boşsa süresiz)<input type="datetime-local" name="endsAt" defaultValue={toTrInput(p.endsAt)} /></label></div>
                {k === "hero" ? <label className="check"><input type="checkbox" name="countdown" defaultChecked={!!p.countdown} /> Bitiş tarihi varsa “Bitişe N gün” geri sayımını göster</label> : null}
                {k === "card" ? <label>Kaçıncı üründen sonra<input type="number" name="position" min={1} max={24} defaultValue={p.position ?? 4} /></label> : null}
                <fieldset><legend>Görüneceği sayfalar</legend>
                  <label className="check"><input type="checkbox" name="where" value="urunler" defaultChecked={p.where.includes("urunler")} /> Tüm ürünler sayfası</label>
                  <label className="check"><input type="checkbox" name="where" value="*" defaultChecked={p.where.includes("*")} /> Tüm kategori sayfaları</label>
                  {cats.map((c) => <label key={c.slug} className="check"><input type="checkbox" name="where" value={c.slug} defaultChecked={p.where.includes(c.slug)} /> Yalnızca kategori: {c.name}</label>)}
                </fieldset>
                <div className="btnrow"><button className="btn">Kaydet</button><a className="mini" href="/urunler" target="_blank" rel="noopener noreferrer">Mağazada gör ↗︎</a></div>
              </form>
            </details>
          );
        })}
      </Panel>
      <Panel title="Öne çıkan ürünler">
        <form action={saveFeatured}>
          <input type="hidden" name="_back" value="/admin/vitrin" />
          <Table head={["Ürün", "Öne çıkar", "Sıra"]} rows={products.map((p) => [
            <div className="tableproduct" key="p">{p.images[0] ? <img src={p.images[0].media.url} alt="" /> : null}<strong>{p.name}</strong><input type="hidden" name="productId" value={p.id} /></div>,
            <label className="check" key="f"><input type="checkbox" name={`f_${p.id}`} defaultChecked={p.featured} /> Vitrinde</label>,
            <input key="o" type="number" name={`o_${p.id}`} defaultValue={p.featuredOrder} aria-label="Sıra" style={{ width: 80, minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} />,
          ])} empty="Yayında ürün yok." />
          <button className="mini primary" style={{ marginTop: 12 }}>Vitrini kaydet</button>
        </form>
      </Panel>
      <Panel title={`Çok satanlar önizleme (son ${home.bestDays} gün)`}>
        <Table head={["Ürün", "Net satış adedi"]} rows={best.map((b) => [b.name, <Pill key="q">{b.sold}</Pill>])} empty="Bu dönemde teslim edilmiş satış yok. Çok satanlar bölümü mağazada boşken gizlenir." />
      </Panel>
    </>
  );
}
