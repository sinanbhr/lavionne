import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { getSetting } from "@/lib/settings";
import { ImageField } from "@/components/admin/ImageField";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Stat, Table, type SP } from "@/components/admin/ui";
import { bumpCookieVersion, saveWelcome } from "./actions";

const daysAgo = (d: number) => new Date(Date.now() - d * 864e5);
const dt = (s: string | null) => (s ? new Date(new Date(s).getTime() + 3 * 3600e3).toISOString().slice(0, 16) : "");

export default async function Popup({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("content");
  const sp = await searchParams;
  const [w, cookie, recent] = await Promise.all([
    getSetting("welcome"), getSetting("cookie"),
    db.consentRecord.findMany({ where: { kind: "COOKIE", createdAt: { gte: daysAgo(30) } }, select: { detail: true } }),
  ]);
  const analyticsYes = recent.filter((r) => (r.detail as { analytics?: boolean } | null)?.analytics).length;
  return (
    <>
      <AdminHeader title="Pop-up ve çerezler" sp={sp} desc="Hoş geldiniz pop-up'ı çerez bandı kapanmadan açılmaz. Analitik ve pazarlama çerezleri yalnızca açık onayla yüklenir." />
      <div className="stats"><Stat label="Çerez sürümü" value={cookie.version} /><Stat label="Son 30 gün tercih" value={recent.length} /><Stat label="Analitik onayı" value={recent.length ? `%${Math.round((analyticsYes / recent.length) * 100)}` : "—"} /><Stat label="Pop-up" value={w.active ? "Açık" : "Kapalı"} /></div>
      <Panel title="Hoş geldiniz pop-up'ı">
        <form className="vform" action={saveWelcome}>
          <input type="hidden" name="_back" value="/admin/popup" />
          <div className="row2"><label>Üst başlık<input name="eyebrow" defaultValue={w.eyebrow} /></label><label>Başlık<input name="title" defaultValue={w.title} required /></label></div>
          <label>Metin<textarea name="text" defaultValue={w.text} /></label>
          <div className="row3"><label>Buton metni<input name="cta" defaultValue={w.cta} /></label><label>Bağlantı<input name="href" defaultValue={w.href} /></label><ImageField label="Görsel" name="image" current={w.image} /></div>
          <div className="row2"><label>Gecikme (sn)<input type="number" name="delaySec" defaultValue={w.delaySec} /></label><label>Aynı ziyaretçiye tekrar gösterim (gün)<input type="number" name="frequencyDays" defaultValue={w.frequencyDays} /></label></div>
          <div className="row2"><label>Başlangıç<input type="datetime-local" name="startsAt" defaultValue={dt(w.startsAt)} /></label><label>Bitiş<input type="datetime-local" name="endsAt" defaultValue={dt(w.endsAt)} /></label></div>
          <div className="lv-togglerow"><span><b>Pop-up yayında</b><br /><small>Kapalıyken ziyaretçilere gösterilmez. Başlangıç/bitiş girilirse yalnızca o aralıkta görünür.</small></span><label className="lv-switch"><input type="checkbox" name="active" role="switch" defaultChecked={w.active} /></label></div>
          <button className="btn">Kaydet</button>
        </form>
      </Panel>
      <Panel title="Çerez politikası sürümü">
        <p className="small">Çerez politikası veya kullanılan çerezler değiştiğinde sürümü yükseltin; tüm ziyaretçilerden yeniden onay istenir. Kabul ve Reddet düğmeleri eşit görünürlüktedir; tercihler sürüm ve tarih ile kaydedilir.</p>
        <form className="btnrow" action={bumpCookieVersion}>
          <input type="hidden" name="_back" value="/admin/popup" />
          <input name="reason" placeholder="Gerekçe (ör. Meta Pixel eklendi)" aria-label="Gerekçe" required style={{ flex: 1, minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} />
          <input type="number" name="reconsentDays" defaultValue={cookie.reconsentDays} aria-label="Yeniden onay süresi (gün)" style={{ width: 110, minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} />
          <button className="mini">Sürümü yükselt</button>
        </form>
        <Table head={["Çerez grubu", "Ne zaman yüklenir"]} rows={[["Zorunlu (oturum, sepet, güvenlik, tercih)", "Her zaman"], ["Analitik (GA4 / GTM)", "Yalnızca onay verilirse"], ["Pazarlama (Meta Pixel vb.)", "Yalnızca onay verilirse"]]} />
      </Panel>
    </>
  );
}
