import Link from "next/link";
import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { pageMeta } from "@/lib/seo";
import { Breadcrumb } from "@/components/store/Listing";
import { STORY_DEFAULTS, parseStory, sameText, titleParts, type StoryIcon, type StorySection } from "@/lib/story";
import type { ReactNode } from "react";

export async function generateMetadata() {
  const p = await db.page.findUnique({ where: { key: "hikayemiz" } });
  return pageMeta({ title: p?.seoTitle ?? "Hikâyemiz", description: p?.seoDesc ?? "Lavionne, gündelik anları güzelleştirmek ve mekânlara ruh katmak için var. Her detay bir sanat.", path: "/hikayemiz" });
}

const ICONS: Record<StoryIcon, ReactNode> = {
  damla: <><path d="M20 4c6 8 10 13 10 19a10 10 0 0 1-20 0c0-6 4-11 10-19z" /><path d="M20 20v14M20 26l-5-4M20 29l5-4" /></>,
  el: <><path d="M10 30c3-1 6-4 7-8l3-10a2 2 0 0 1 4 1l-2 8" /><path d="M22 21l4-9a2 2 0 0 1 4 1l-4 11" /><path d="M26 24l3-6a2 2 0 0 1 3.5 1.5L28 32H14" /></>,
  yildiz: <><circle cx="20" cy="20" r="13" /><path d="M20 7v26M7 20h26M11 11l18 18" /></>,
  yaprak: <><path d="M8 32C8 16 18 8 33 7c0 15-9 25-25 25z" /><path d="M8 32 24 16" /></>,
  alev: <><path d="M20 5c5 6 8 10 8 15a8 8 0 0 1-16 0c0-3 2-6 4-8 0 3 1 5 3 5-1-4 0-8 1-12z" /><path d="M14 33h12" /></>,
  kalp: <path d="M20 33S7 25 7 15a6.5 6.5 0 0 1 13-2 6.5 6.5 0 0 1 13 2c0 10-13 18-13 18z" />,
};

function Title({ text }: { text: string }) {
  const [a, b] = titleParts(text);
  return <h2>{a}{b ? <i>{b}</i> : null}</h2>;
}

/** Paragraf: **kalın** desteği, HTML kabul etmez. */
function Para({ text }: { text: string }) {
  const parts = text.split(/\*\*([^*]+)\*\*/g);
  return <p>{parts.map((x, i) => (i % 2 ? <strong key={i}>{x}</strong> : x))}</p>;
}

const ATOLYE = "/media/site/atolye.webp";

function Split({ s, img, alt, eyebrow, title, rev }: { s: StorySection; img: string; alt: string; eyebrow: string; title: string; rev?: boolean }) {
  const atolye = img === ATOLYE;
  return (
    <section className={`lv-st-split${rev ? " rev" : ""}`}>
      <div className={`lv-st-ph${atolye ? " lv-st-ph-atolye" : ""}`}><img src={img} srcSet={atolye ? "/media/site/atolye-720.webp 720w, /media/site/atolye.webp 1086w" : undefined} sizes="(max-width: 740px) 100vw, 50vw" alt={alt} loading="lazy" /></div>
      <div><div className="eyebrow">{eyebrow}</div><Title text={title} />{s.paras.map((p, i) => <Para key={i} text={p} />)}</div>
    </section>
  );
}

const FALLBACK: StorySection[] = [{ title: null, paras: ["Bizce sanat yalnızca duvarlarda sergilenmez. Bazen bir mumun ışığında, bazen bir objenin dokusunda, bazen de yaşam alanınızın en küçük köşesinde hayat bulur.", "Lavionne, gündelik anları güzelleştirmek, mekânlara ruh katmak ve sıradan olanı özel kılmak için var."] }];

export default async function StoryPage() {
  const [p, brand, st] = await Promise.all([db.page.findUnique({ where: { key: "hikayemiz" } }), getSetting("brand"), getSetting("story")]);
  const quoteNorm = st.quote.toLocaleLowerCase("tr-TR").replace(/[^\p{L}]+/gu, "");
  const secs = (p?.status === "PUBLISHED" ? parseStory(p.body) : FALLBACK).map((s) => ({
    ...s,
    // Alıntı olarak ayrıca gösterilen cümleyi metinde tekrar etme
    paras: quoteNorm ? s.paras.filter((x) => !x.toLocaleLowerCase("tr-TR").replace(/[^\p{L}]+/gu, "").endsWith(quoteNorm)) : s.paras,
  })).filter((s) => s.paras.length);
  const n = (i: number) => String(i + 1).padStart(2, "0");
  const titleOf = (s: StorySection, i: number) => (!s.title || sameText(s.title, st.heroLead) ? (i === 0 ? brand.tagline : "") : s.title);
  const [s1, s2, s3, ...rest] = secs;
  // Eski varsayılan görsel kayıtlıysa yeni marka fotoğrafını kullan
  const heroImage = !st.heroImage || st.heroImage === "/media/demo/urun-3.webp" ? STORY_DEFAULTS.heroImage : st.heroImage;
  const heroSrcSet = heroImage === STORY_DEFAULTS.heroImage ? "/media/site/hikayemiz-900.webp 900w, /media/site/hikayemiz.webp 1672w" : undefined;
  // Eski varsayılan (demo) görsel kayıtlıysa atölye fotoğrafını kullan
  const ctaImage = !st.ctaImage || st.ctaImage === "/media/demo/urun-1.webp" ? STORY_DEFAULTS.ctaImage : st.ctaImage;
  const img = (i: number) => (i === 0 && (!st.images[0] || st.images[0] === "/media/demo/urun-1.webp") ? ATOLYE : st.images[i] || heroImage);
  return (
    <div className="wrap lv-st">
      <Breadcrumb items={[{ name: "Ana sayfa", href: "/" }, { name: "Hikâyemiz" }]} />
      <section className="lv-st-hero lv-st-fit" aria-labelledby="lv-story-title">
        <img src={heroImage} srcSet={heroSrcSet} sizes="(max-width: 740px) 100vw, 1352px" alt="LA VIONNE el yapımı vazolar, ateş çukurları, mumlar ve heykelsi objeler" fetchPriority="high" />
        <div className="lv-st-in"><div className="eyebrow">LA VIONNE / MARKA HİKÂYEMİZ</div><h1 id="lv-story-title">Sanatla <i>yaşamak.</i></h1>{st.heroLead ? <p>{st.heroLead}</p> : null}</div>
      </section>
      {s1 ? <Split s={s1} img={img(0)} alt="LA VIONNE atölyesinde el yapımı mum dökümü" eyebrow={`01 / ${st.eyebrows[0] ?? ""}`} title={titleOf(s1, 0)} /> : null}
      {st.values.length ? (
        <section className="lv-st-values" aria-label="Değerlerimiz">
          {st.values.map((v, i) => <div key={i}><svg viewBox="0 0 40 40" aria-hidden="true">{ICONS[v.icon] ?? ICONS.yildiz}</svg><h3>{v.title}</h3><p>{v.text}</p></div>)}
        </section>
      ) : null}
      {s2 ? <Split s={s2} img={img(1)} alt="El yapımı LA VIONNE mumları" eyebrow={`02 / ${st.eyebrows[1] ?? ""}`} title={titleOf(s2, 1)} rev /> : null}
      {st.quote ? <section className="lv-st-quote"><blockquote>{st.quote}</blockquote><div className="eyebrow">LA VIONNE</div></section> : null}
      {s3 ? (
        <section className="lv-st-strip">
          <figure><img src={img(2)} alt="LA VIONNE objeleri" loading="lazy" /></figure>
          <figure><img src={img(3)} alt="LA VIONNE mumları" loading="lazy" /></figure>
          <figure><img src={img(4)} alt="LA VIONNE dokuları" loading="lazy" /></figure>
          <div className="lv-st-txt"><div className="eyebrow">03 / {st.eyebrows[2] ?? ""}</div>{titleOf(s3, 2) ? <Title text={titleOf(s3, 2)} /> : null}{s3.paras.map((x, i) => <Para key={i} text={x} />)}</div>
        </section>
      ) : null}
      {rest.map((s, i) => <Split key={i} s={s} img={img(i % 2)} alt="LA VIONNE" eyebrow={`${n(i + 3)} /`} title={titleOf(s, i + 3)} rev={i % 2 === 0} />)}
      <section className="lv-st-cta">
        <div className="lv-st-in"><div className="eyebrow">{st.ctaEyebrow}</div><Title text={brand.tagline} /><p>{st.ctaText}</p><Link className="btn light" href={st.ctaHref}>{st.ctaLabel} <span>↗︎</span></Link></div>
        <div className="lv-st-ph"><img src={ctaImage} srcSet={ctaImage === STORY_DEFAULTS.ctaImage ? "/media/site/hikayemiz-kapanis-900.webp 900w, /media/site/hikayemiz-kapanis.webp 1673w" : undefined} sizes="(max-width: 740px) 100vw, 62vw" alt="LA VIONNE dekoratif mumlar, geyik ve çam mumları, vazo ve şamdanlar" loading="lazy" /></div>
      </section>
    </div>
  );
}
