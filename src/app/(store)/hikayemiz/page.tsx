import { db } from "@/lib/db";
import { getSetting } from "@/lib/settings";
import { pageMeta } from "@/lib/seo";
import { RichText } from "@/components/store/RichText";
import { Breadcrumb } from "@/components/store/Listing";

export async function generateMetadata() {
  const p = await db.page.findUnique({ where: { key: "hikayemiz" } });
  return pageMeta({ title: p?.seoTitle ?? "Hikâyemiz", description: p?.seoDesc ?? "Lavionne, gündelik anları güzelleştirmek ve mekânlara ruh katmak için var. Her detay bir sanat.", path: "/hikayemiz" });
}

export default async function StoryPage() {
  const [p, brand] = await Promise.all([db.page.findUnique({ where: { key: "hikayemiz" } }), getSetting("brand")]);
  return (
    <div className="wrap lv-page">
      <Breadcrumb items={[{ name: "Ana sayfa", href: "/" }, { name: "Hikâyemiz" }]} />
      <section className="section lv-story" aria-labelledby="lv-story-title" style={{ paddingTop: 12 }}>
        <div><div className="eyebrow">LA VIONNE / MARKA HİKÂYEMİZ</div><h1 id="lv-story-title">Sanatla <i>yaşamak.</i></h1></div>
        <div className="lv-story-copy">
          {p?.status === "PUBLISHED" ? <RichText source={p.body} /> : (
            <>
              <p>Bizce sanat yalnızca duvarlarda sergilenmez. Bazen bir mumun ışığında, bazen bir objenin dokusunda, bazen de yaşam alanınızın en küçük köşesinde hayat bulur.</p>
              <p>Lavionne, gündelik anları güzelleştirmek, mekânlara ruh katmak ve sıradan olanı özel kılmak için var.</p>
            </>
          )}
          <strong data-brand-tag="">{brand.tagline}</strong>
        </div>
      </section>
    </div>
  );
}
