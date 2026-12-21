import { requireStaffPage } from "@/lib/admin-auth";
import { getSetting } from "@/lib/settings";
import { themeState } from "@/lib/themes";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Stat, type SP } from "@/components/admin/ui";
import { MOTIF_LABEL, pickActiveTheme, type SeasonalTheme } from "@/lib/theme-presets";
import { THEME_PRESETS } from "@/lib/theme-presets";
import { addTheme, removeTheme, saveTheme, toggleTheme } from "./actions";

const dt = (s: string | null) => (s ? new Date(new Date(s).getTime() + 3 * 3600e3).toISOString().slice(0, 16) : "");
const fmt = (s: string) => new Date(s).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const nowMs = () => Date.now();

function status(t: SeasonalTheme, live: SeasonalTheme | null, now: number): { label: string; tone?: "ok" | "bad"; note?: string } {
  if (!t.active) return { label: "Kapalı" };
  if (live?.key === t.key) return { label: "Yayında", tone: "ok", note: t.endsAt ? `${fmt(t.endsAt)} tarihinde kendiliğinden kapanır` : "Siz kapatana kadar yayında" };
  if (t.startsAt && new Date(t.startsAt).getTime() > now) return { label: "Planlı", note: `${fmt(t.startsAt)} tarihinde kendiliğinden açılır` };
  if (t.endsAt && new Date(t.endsAt).getTime() <= now) return { label: "Süresi doldu", note: "Bitiş tarihi geçti; tarihi güncelleyin veya kapatın" };
  return { label: "Beklemede", tone: "bad", note: `Aynı anda "${live?.name}" yayında; sırada önce gelen tema gösterilir` };
}

export default async function Themes({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("content");
  const sp = await searchParams;
  const [{ list }, st] = await Promise.all([getSetting("themes"), themeState()]);
  const now = nowMs();
  const live = pickActiveTheme(list, new Date(now));
  const next = list.filter((t) => t.active && t.startsAt && new Date(t.startsAt).getTime() > now).sort((a, b) => a.startsAt!.localeCompare(b.startsAt!))[0];
  return (
    <>
      <AdminHeader title="Özel gün temaları" sp={sp} desc="Yılbaşı, Sevgililer Günü, Anneler Günü gibi dönemlerde siteyi temaya bürüyün. Logo, slogan ve sayfa düzeni değişmez; renkler, duyuru bandı, süsler ve yağış animasyonu eklenir. Hareket azaltma tercihi olan ziyaretçilere animasyon gösterilmez; ödeme, sepet ve hesap sayfalarında yağış durur." />
      <div className="stats">
        <Stat label="Yayındaki tema" value={live ? live.name : "Yok"} />
        <Stat label="Sıradaki planlı tema" value={next ? `${next.name} · ${fmt(next.startsAt!)}` : "—"} />
        <Stat label="Tema sayısı" value={list.length} />
        <Stat label="Önizleme" value={st.preview && st.theme ? st.theme.name : "Kapalı"} />
      </div>
      {st.preview && st.theme ? (
        <div className="lv-togglerow" style={{ marginTop: 16 }}>
          <span><b>Önizleme açık: {st.theme.name}</b><br /><small>Mağazayı yalnızca siz bu temayla görüyorsunuz (2 saat).</small></span>
          <span className="btnrow"><a className="mini" href="/" target="_blank" rel="noreferrer">Mağazayı aç ↗︎</a><a className="mini" href="/admin/temalar/onizle?kapat=1">Önizlemeyi kapat</a></span>
        </div>
      ) : null}

      <div className="lv-themes">
        {list.map((t) => {
          const s = status(t, live, now);
          const preset = THEME_PRESETS.some((p) => p.key === t.key);
          return (
            <section className="panel lv-theme" id={`tema-${t.key}`} key={t.key}>
              <div className="lv-theme-head">
                <div className="lv-theme-sw" aria-hidden="true"><i style={{ background: t.dark }} /><i style={{ background: t.accent }} /><i style={{ background: t.paper }} /></div>
                <div style={{ flex: 1 }}><h3>{t.name}</h3><small>{MOTIF_LABEL[t.motif]}</small></div>
                <Pill tone={s.tone}>{s.label}</Pill>
                <form action={toggleTheme}><input type="hidden" name="_back" value="/admin/temalar" /><input type="hidden" name="key" value={t.key} /><input type="hidden" name="on" value={t.active ? "0" : "1"} /><button className={`mini${t.active ? "" : " primary"}`}>{t.active ? "Kapat" : "Aç"}</button></form>
                <a className="mini" href={`/admin/temalar/onizle?tema=${t.key}`}>Önizle ↗︎</a>
              </div>
              {s.note ? <p className="small" style={{ margin: "8px 0 0", color: "#6f6b63" }}>{s.note}</p> : null}
              <details className="lv-theme-edit">
                <summary>Ayarları düzenle</summary>
                <form className="vform" action={saveTheme}>
                  <input type="hidden" name="_back" value={`/admin/temalar#tema-${t.key}`} /><input type="hidden" name="key" value={t.key} />
                  <div className="row3">
                    <label>Tema adı<input name="name" defaultValue={t.name} maxLength={60} required /></label>
                    <label>Süs türü<select name="motif" defaultValue={t.motif}>{Object.entries(MOTIF_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                    <label>Yoğunluk<select name="density" defaultValue={t.density}><option value="sade">Sade</option><option value="normal">Normal</option><option value="bol">Bol</option></select></label>
                  </div>
                  <div className="row2">
                    <label>Başlangıç (boşsa hemen)<input type="datetime-local" name="startsAt" defaultValue={dt(t.startsAt)} /></label>
                    <label>Bitiş (boşsa siz kapatana kadar)<input type="datetime-local" name="endsAt" defaultValue={dt(t.endsAt)} /></label>
                  </div>
                  <div className="lv-theme-checks">
                    <label className="lv-switch"><input type="checkbox" role="switch" name="particles" defaultChecked={t.particles} /> Yağış animasyonu</label>
                    <label className="lv-switch"><input type="checkbox" role="switch" name="garland" defaultChecked={t.garland} /> Menü altı girland</label>
                    <label className="lv-switch"><input type="checkbox" role="switch" name="hanging" defaultChecked={t.hanging} /> Açılış görselinde asılı süsler</label>
                  </div>
                  <div className="row3">
                    <label>Koyu renk (bant, buton)<input type="color" name="dark" defaultValue={t.dark} /></label>
                    <label>Vurgu rengi<input type="color" name="accent" defaultValue={t.accent} /></label>
                    <label>Zemin rengi<input type="color" name="paper" defaultValue={t.paper} /></label>
                  </div>
                  <label>Duyuru bandı<input name="announce" defaultValue={t.announce} maxLength={160} /></label>
                  <div className="row2">
                    <label>Açılış üst etiketi<input name="eyebrow" defaultValue={t.eyebrow} maxLength={60} /></label>
                    <label>Fotoğraf etiketi<input name="tag" defaultValue={t.tag} maxLength={40} /></label>
                  </div>
                  <div className="row2">
                    <label>Avantaj satırı (açılışın altında)<input name="ticker" defaultValue={t.ticker} maxLength={60} /></label>
                    <label>Ürün rozeti<input name="badge" defaultValue={t.badge} maxLength={30} /></label>
                  </div>
                  <label className="lv-togglerow"><span><b>Tema açık</b><br /><small>Açık ve tarih aralığındaysa sitede görünür.</small></span><span className="lv-switch"><input type="checkbox" role="switch" name="active" defaultChecked={t.active} /></span></label>
                  <button className="btn">Kaydet</button>
                </form>
                <form action={removeTheme} style={{ marginTop: 10 }}><input type="hidden" name="_back" value="/admin/temalar" /><input type="hidden" name="key" value={t.key} /><button className="mini">{preset ? "Varsayılan ayarlara dön" : "Temayı sil"}</button></form>
              </details>
            </section>
          );
        })}
      </div>

      <Panel title="Yeni tema">
        <p className="small">Babalar Günü, Kara Cuma, Ramazan gibi dönemler için hazır süslerden birini seçerek tema oluşturun; ardından renk ve metinleri düzenleyin.</p>
        <form className="vform" action={addTheme}>
          <input type="hidden" name="_back" value="/admin/temalar" />
          <div className="row2"><label>Tema adı<input name="name" placeholder="ör. Babalar Günü" maxLength={60} required /></label>
            <label>Süs türü<select name="motif" defaultValue="yaprak">{Object.entries(MOTIF_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label></div>
          <button className="mini primary">Tema oluştur</button>
        </form>
      </Panel>
    </>
  );
}
