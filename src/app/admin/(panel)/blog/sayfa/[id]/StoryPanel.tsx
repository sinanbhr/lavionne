import { getSetting } from "@/lib/settings";
import { Panel } from "@/components/admin/ui";
import { ImageField } from "@/components/admin/ImageField";
import { STORY_ICONS } from "@/lib/story";
import { resetStoryImages, saveStory } from "./story-actions";

const SLOTS = ["1. bölüm görseli", "2. bölüm görseli", "Galeri büyük görsel", "Galeri görsel 2", "Galeri görsel 3"];

/** Hikâyemiz sayfasının görsel düzeni. Metin bölümleri yukarıdaki İçerik alanındaki ## başlıklardan gelir. */
export async function StoryPanel({ back }: { back: string }) {
  const st = await getSetting("story");
  const v = [0, 1, 2].map((i) => st.values[i] ?? { icon: "yildiz", title: "", text: "" });
  return (
    <Panel title="Sayfa düzeni ve görseller">
      <p className="small">Metin bölümleri yukarıdaki <b>İçerik</b> alanından gelir: her <code>## başlık</code> yeni bir bölüm açar. 1. bölüm görselle yan yana, 2. bölüm ters yönde, 3. bölüm galerinin yanında gösterilir. Alıntıyla aynı cümle metinde varsa tekrar gösterilmez.</p>
      <form className="vform" action={saveStory}>
        <input type="hidden" name="_back" value={back} />
        <div className="row2"><ImageField label="Açılış görseli" name="heroImage" current={st.heroImage} /><label>Açılış cümlesi<textarea name="heroLead" defaultValue={st.heroLead} maxLength={200} style={{ minHeight: 76 }} /></label></div>
        <div className="row3">{SLOTS.slice(0, 3).map((l, i) => <ImageField key={i} label={l} name={`img${i}`} current={st.images[i]} />)}</div>
        <div className="row3">{SLOTS.slice(3).map((l, i) => <ImageField key={i} label={l} name={`img${i + 3}`} current={st.images[i + 3]} />)}<ImageField label="Kapanış bandı görseli" name="ctaImage" current={st.ctaImage} /></div>
        <div className="row3">{[0, 1, 2].map((i) => <label key={i}>{i + 1}. bölüm etiketi<input name={`eb${i}`} defaultValue={st.eyebrows[i] ?? ""} maxLength={30} /></label>)}</div>
        <fieldset className="lv-st-admin-values"><legend>Değerler satırı (başlığı boş bırakılan gösterilmez)</legend>
          {v.map((x, i) => (
            <div className="row3" key={i}>
              <label>İkon<select name={`vIcon${i}`} defaultValue={x.icon}>{Object.entries(STORY_ICONS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Başlık<input name={`vTitle${i}`} defaultValue={x.title} maxLength={60} /></label>
              <label>Kısa metin<input name={`vText${i}`} defaultValue={x.text} maxLength={220} /></label>
            </div>
          ))}
        </fieldset>
        <label>Alıntı (boşsa gösterilmez)<input name="quote" defaultValue={st.quote} maxLength={200} /></label>
        <div className="row2"><label>Kapanış etiketi<input name="ctaEyebrow" defaultValue={st.ctaEyebrow} maxLength={40} /></label><label>Kapanış metni<input name="ctaText" defaultValue={st.ctaText} maxLength={200} /></label></div>
        <div className="row2"><label>Buton metni<input name="ctaLabel" defaultValue={st.ctaLabel} maxLength={40} /></label><label>Buton bağlantısı<input name="ctaHref" defaultValue={st.ctaHref} /></label></div>
        <button className="btn">Düzeni kaydet</button>
      </form>
      <form action={resetStoryImages} style={{ marginTop: 10 }}><input type="hidden" name="_back" value={back} /><button className="mini">Görselleri varsayılana döndür</button></form>
    </Panel>
  );
}
