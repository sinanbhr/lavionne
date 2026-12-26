import Link from "next/link";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { bestSellers, featuredProducts, listProducts } from "@/lib/services/catalog";
import { toCard } from "@/lib/services/cards";
import { TrackedCards } from "@/components/store/ItemList";
import { NewsletterForm } from "@/components/store/Newsletter";
import { currentTheme } from "@/lib/themes";
import { heroTexts } from "@/lib/home-hero";
import { HangingOrnaments } from "@/components/store/ThemeShapes";



/** Fotoğraflar kırpılmasın: yüklenen görsellerin ortanca en/boy oranı. */
function photoRatio(imgs: ({ width: number | null; height: number | null } | null)[]) {
  const r = imgs.flatMap((m) => (m?.width && m.height ? [m.width / m.height] : [])).sort((a, b) => a - b);
  const mid = r.length ? r[Math.floor(r.length / 2)]! : 1.25;
  return String(Math.min(1.8, Math.max(0.7, mid)).toFixed(3));
}

export default async function HomePage() {
  const home = await db.homeSettings.findUnique({ where: { id: 1 } });
  const [brand, featured, all, best, collections, posts] = await Promise.all([
    getSetting("brand"),
    featuredProducts(),
    listProducts({ perPage: 8 }),
    home?.showBest === false ? Promise.resolve([]) : bestSellers(home?.bestDays ?? 30, 4),
    db.category.findMany({ where: { active: true, archivedAt: null, parentId: null }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }], take: 12, include: { image: true } }),
    db.blogPost.findMany({ where: { OR: [{ status: "PUBLISHED" }, { status: "SCHEDULED", publishAt: { lte: new Date() } }] }, orderBy: { publishAt: "desc" }, take: 3, include: { cover: true } }),
  ]);
  const theme = await currentTheme();
  const hero = heroTexts(home?.blocks);
  const [l1, l2] = brand.tagline.replace(/\.$/, "").split(/ (?=bir )/);

  return (
    <>
      <div className="wrap">
        <section aria-labelledby="main-title" className="hero lv-hero-fit">
          <div className="hero-copy">
            <div className="eyebrow">{theme?.eyebrow || hero.eyebrow}</div>
            <div>
              <h1 id="main-title" data-brand-hero="">{l2 ? <>{l1} <br /><em>{l2}.</em></> : brand.tagline}</h1>
              <p>Bir mumun ışığında, bir objenin formunda, bir mekânın ruhunda. Yaşam alanınıza sanat ve zarafet katan parçaları keşfedin.</p>
            </div>
            <div className="hero-bottom">
              <Link className="btn" href="/urunler">Alışverişe başla <span>↗︎</span></Link>
              <span className="eyebrow">FORM / IŞIK / DOKU</span>
            </div>
          </div>
          <div className="hero-photo">
            {theme?.hanging ? <HangingOrnaments motif={theme.motif} /> : null}
            <img alt="La Vionne yılbaşı koleksiyonu: geyik ve çam ağacı mumlar, burgu mum, dalgalı vazo ve heykelsi dekoratif objeler" fetchPriority="high" width={1672} height={941} src="/media/site/ana-gorsel-yilbasi.webp" srcSet="/media/site/ana-gorsel-yilbasi-900.webp 900w, /media/site/ana-gorsel-yilbasi.webp 1672w" sizes="(max-width: 740px) 100vw, 56vw" />
            {hero.tagShow ? <div className="photo-tag"><span>{theme?.tag || hero.tag}</span><Link aria-label="Koleksiyona git" href="/urunler">↗︎</Link></div> : null}
          </div>
        </section>
        <div className="ticker"><span>{theme?.ticker || <>◇ &nbsp; Özenli paketleme</>}</span><span>○ &nbsp; Güvenli ödeme</span><span>↗︎ &nbsp; Sipariş ve kargo takibi</span></div>

        {collections.length ? (
          <section className="section" id="koleksiyonlar">
            <div className="section-head">
              <div><div className="eyebrow">01 / Koleksiyonlar</div><h2>Koleksiyonları keşfet.</h2></div>
              <Link className="textlink" href="/urunler">Tümünü keşfet ↗︎</Link>
            </div>
            <div className="collections lv-row" style={{ "--lv-ratio": photoRatio(collections.map((c) => c.image)) } as React.CSSProperties}>
              {collections.map((c, i) => (
                <Link className="collection" href={`/koleksiyonlar/${c.slug}`} key={c.id}>
                  <div className="photo">{c.image ? <img src={c.image.url} alt={c.image.alt ?? c.name} loading="lazy" width={1024} height={1024} /> : null}</div>
                  <div className="labelrow"><h3>{c.name}</h3><span className="index">{String(i + 1).padStart(2, "0")} ↗︎</span></div>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        {featured.length ? (
          <section className="section" id="featuredSection">
            <div className="section-head">
              <div><div className="eyebrow">02 / Editörün seçkisi</div><h2 id="featuredTitle">{home?.featuredTitle ?? "Öne çıkanlar."}</h2></div>
              <Link className="textlink" href="/urunler">Tüm ürünler ↗︎</Link>
            </div>
            <div className="products" id="featuredGrid"><TrackedCards list={{ id: "anasayfa-one-cikanlar", name: "Ana sayfa · Öne çıkanlar" }} items={featured.map(toCard)} /></div>
          </section>
        ) : null}

        <section className="section shop" id="urunler">
          <div className="section-head">
            <div><div className="eyebrow">02 / Lavionne seçkisi</div><h2>Tüm ürünler.</h2></div>
            <Link className="textlink" href="/urunler">Mağazaya git ↗︎</Link>
          </div>
          <div aria-label="Ürün kategorileri" className="filters">
            <Link className="filter active" href="/urunler">Tümü</Link>
            {collections.map((c) => <Link className="filter" key={c.id} href={`/koleksiyonlar/${c.slug}`}>{c.name}</Link>)}
          </div>
          {all.items.length
            ? <div className="products" id="products"><TrackedCards list={{ id: "anasayfa-urunler", name: "Ana sayfa · Ürünler" }} items={all.items.map(toCard)} /></div>
            : <p className="lv-empty">Yakında yeni parçalar burada olacak.</p>}
        </section>

        {best.length ? (
          <section className="section" id="bestSection">
            <div className="section-head">
              <div><div className="eyebrow">LAVIONNE / FAVORİLER</div><h2>En çok satanlar.</h2></div>
              <span className="muted small" id="bestPeriod">Son {home?.bestDays ?? 30} gün · teslim edilenler</span>
            </div>
            <div className="products" id="bestGrid"><TrackedCards list={{ id: "anasayfa-cok-satanlar", name: "Ana sayfa · Çok satanlar" }} items={best.map(toCard)} /></div>
          </section>
        ) : null}
      </div>

      <section className="feature" id="circle">
        <div className="feature-photo lv-fit-circle"><img alt="La Vionne yılbaşı mum koleksiyonu: geyik, çam ağacı ve burgu mumlar" width={855} height={717} loading="lazy" src="/media/site/circle.webp" /></div>
        <div className="feature-copy">
          <div className="eyebrow">03 / LAVIONNE DÜNYASI</div>
          <h2>İyi tasarım.<br />Güzel <i>ayrıcalıklar.</i></h2>
          <p>Özel koleksiyonlara erken erişim, size özel ayrıcalıklar ve her alışverişte yeni bir avantaj. Lavionne dünyasının bir parçası olun.</p>
          <Link className="btn light" href="/hesabim/kayit">Lavionne Dünyası&apos;na katıl <span>↗︎</span></Link>
        </div>
      </section>

      <div className="wrap">
        <section className="section lv-story" id="hikaye" aria-labelledby="lv-story-title">
          <div><div className="eyebrow">LA VIONNE / MARKA HİKÂYEMİZ</div><h2 id="lv-story-title">Sanatla <i>yaşamak.</i></h2></div>
          <div className="lv-story-copy">
            <p>Bizce sanat yalnızca duvarlarda sergilenmez. Bazen bir mumun ışığında, bazen bir objenin dokusunda, bazen de yaşam alanınızın en küçük köşesinde hayat bulur.</p>
            <p>Lavionne, gündelik anları güzelleştirmek, mekânlara ruh katmak ve sıradan olanı özel kılmak için var.</p>
            <strong data-brand-tag="">{brand.tagline}</strong>
          </div>
        </section>
      </div>

      <div className="wrap">
        {posts.length ? (
          <section className="section" id="dergi">
            <div className="section-head">
              <div><div className="eyebrow">LAVIONNE JOURNAL / BLOG</div><h2>İlham veren notlar.</h2></div>
              <Link className="textlink" href="/blog">Tüm yazılar ↗︎</Link>
            </div>
            <div className="journal">
              {posts.map((a) => (
                <article className="article" key={a.id}>
                  <Link href={`/blog/${a.slug}`}>
                    <div className="photo">{a.cover ? <img alt={a.coverAlt ?? a.title} height={1024} loading="lazy" src={a.cover.url} width={1024} /> : null}</div>
                    <div className="eyebrow">{a.category ?? "Journal"} · {a.readMinutes} dk okuma</div>
                    <h3>{a.title}</h3>
                    <p>{a.excerpt}</p>
                    <span className="textlink">Yazıyı oku ↗︎</span>
                  </Link>
                </article>
              ))}
            </div>
          </section>
        ) : null}
        <section className="newsletter" id="bulten">
          <div>
            <div className="eyebrow" style={{ marginBottom: 12 }}>THE LAVIONNE LETTER</div>
            <h2>Biraz ilham.<br /><i>Her ay.</i></h2>
            <p>Yeni koleksiyonlar, sanatla yaşamak üzerine notlar ve üyelerimize özel ayrıcalıklar. İlham, posta kutunuzda.</p>
          </div>
          <NewsletterForm />
        </section>
      </div>
    </>
  );
}
