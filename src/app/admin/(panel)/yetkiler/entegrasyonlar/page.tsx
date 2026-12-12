import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { appEnv, siteUrl } from "@/lib/env";
import { INTEGRATION_GROUPS, cfg, fieldStates, type FieldState, type IntegrationGroup } from "@/lib/secrets";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, type SP } from "@/components/admin/ui";
import { saveIntegration, testNetgsm, testSmtp } from "./actions";

export const dynamic = "force-dynamic";
const BACK = "/admin/yetkiler/entegrasyonlar";
const H = () => <input type="hidden" name="_back" value={BACK} />;

function groupStatus(g: IntegrationGroup, st: Record<string, FieldState>) {
  const req = g.fields.filter((f) => f.required);
  const set = req.filter((f) => st[f.name]!.source !== "none").length;
  const fromEnv = req.some((f) => st[f.name]!.source === "env");
  if (set === req.length) return { ok: true, text: fromEnv ? "Tanımlı (sunucu ortamından)" : "Tanımlı" };
  return { ok: false, text: set ? `Eksik (${set}/${req.length})` : "Eksik" };
}

export default async function Integrations({ searchParams }: { searchParams: SP }) {
  const { staff } = await requireStaffPage("settings");
  const sp = await searchParams;
  const st = await fieldStates();
  const owner = staff.role === "OWNER";
  const byIds = [...new Set(Object.values(st).map((s) => s.by).filter(Boolean))] as string[];
  const people = new Map((await db.staffUser.findMany({ where: { id: { in: byIds } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
  const broken = Object.entries(st).filter(([, s]) => s.broken).map(([k]) => k);
  const adsToken = owner ? cfg("ADS_EXPORT_TOKEN") : undefined;

  return (
    <>
      <AdminHeader title="Entegrasyon bilgileri" sp={sp} desc={`Ortam: ${appEnv()}. Bilgiler veritabanında şifreli (AES-256-GCM) saklanır; parolalar ve gizli anahtarlar bir daha ekranda gösterilmez. Panelde girilen değer, sunucu ortam değişkeninden önce gelir.`} />
      <p className="btnrow" style={{ marginBottom: 18 }}><Link className="mini" href="/admin/yetkiler">← Yetkiler ve ayarlar</Link></p>
      {!owner ? <div className="admin-flash err" role="note">Bu bilgileri yalnızca işletme sahibi değiştirebilir. Siz yalnızca durumlarını görebilirsiniz.</div> : null}
      {broken.length ? <div className="admin-flash err" role="alert">Şu alanlar çözülemedi (sunucudaki SESSION_SECRET değişmiş olabilir); lütfen yeniden girin: {broken.join(", ")}</div> : null}

      {INTEGRATION_GROUPS.map((g) => {
        const s = groupStatus(g, st);
        const last = g.fields.map((f) => st[f.name]!).filter((x) => x.at).sort((a, b) => (a.at! < b.at! ? 1 : -1))[0];
        return (
          <section key={g.id} id={g.id}>
            <Panel title={g.title} actions={<Pill tone={s.ok ? "ok" : "bad"}>{s.text}</Pill>}>
              <p className="hint" style={{ marginTop: 0 }}>{g.desc}</p>
              {g.id === "paytr" ? <p className="hint">Bildirim (callback) URL: <code style={{ wordBreak: "break-all" }}>{siteUrl()}/api/payments/paytr/webhook</code></p> : null}
              {g.id === "ads" && adsToken ? <p className="hint">Zamanlanmış yükleme bağlantısı: <code style={{ wordBreak: "break-all" }}>{siteUrl()}/api/ads/donusumler?anahtar={adsToken}</code></p> : null}
              <form className="vform" action={saveIntegration} autoComplete="off">
                <H /><input type="hidden" name="group" value={g.id} />
                <fieldset disabled={!owner} style={{ border: 0, padding: 0, margin: 0, display: "grid", gap: 12 }}>
                  <div className="row2">
                    {g.fields.map((f) => {
                      const fs = st[f.name]!;
                      return (
                        <label key={f.name}>
                          {f.label}
                          {f.kind === "select" ? (
                            <select name={f.name} defaultValue={fs.value ?? f.options![0]![0]}>{f.options!.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                          ) : f.kind === "secret" ? (
                            <input name={f.name} type="password" autoComplete="new-password" spellCheck={false}
                              placeholder={fs.source === "panel" ? `Kayıtlı ${fs.hint ?? ""} · değiştirmek için yazın` : fs.source === "env" ? "Sunucu ortamında tanımlı · panelden değiştirmek için yazın" : "Girilmedi"} />
                          ) : (
                            <input name={f.name} defaultValue={fs.value ?? ""} placeholder={f.placeholder} spellCheck={false} />
                          )}
                          {f.kind === "secret" && fs.source === "panel" ? <small><input type="checkbox" name={`sil_${f.name}`} /> Paneldeki değeri sil</small> : null}
                          {f.help ? <small className="hint">{f.help}</small> : null}
                        </label>
                      );
                    })}
                  </div>
                  {g.id === "smtp" && st.SMTP_TLS?.value === "none" ? <div className="admin-flash err" role="note">Şifresiz SMTP açık: e-posta parolası ve gönderilen e-postalar internette açık metin gidiyor. Sağlayıcınızdan TLS desteği isteyin veya işlem e-postaları için TLS destekleyen bir servise geçin.</div> : null}
                  {g.id === "smtp" ? <label style={{ flexDirection: "row", gap: 8, alignItems: "center", display: "flex" }}><input type="checkbox" name="sifresiz_onay" /> Şifresiz seçersem parolanın açık metin gideceğini biliyorum</label> : null}
                  {g.id === "paytr" ? <label style={{ flexDirection: "row", gap: 8, alignItems: "center", display: "flex" }}><input type="checkbox" name="canli_onay" /> Canlı modda gerçek ödeme alınacağını onaylıyorum</label> : null}
                  <div className="btnrow" style={{ alignItems: "end" }}>
                    {staff.mfaEnabled ? <label style={{ maxWidth: 220 }}>Doğrulama kodu (Authenticator)<input name="mfa" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} required autoComplete="one-time-code" placeholder="6 haneli kod" /></label> : null}
                    <button className="mini primary">Kaydet</button>
                    {g.id === "ads" ? <button className="mini" name="op" value="uret">Yeni anahtar üret</button> : null}
                  </div>
                </fieldset>
              </form>
              {g.id === "smtp" && owner ? (
                <form className="btnrow" action={testSmtp} style={{ marginTop: 14 }}>
                  <H />
                  <input name="to" type="email" required placeholder="Test e-postasının gideceği adres (ör. kendi Gmail adresiniz)" aria-label="Test alıcısı" style={{ flex: 1, minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} />
                  <button className="mini">Test e-postası gönder</button>
                </form>
              ) : null}
              {g.id === "netgsm" && owner ? (
                <form className="btnrow" action={testNetgsm} style={{ marginTop: 14 }}><H /><button className="mini">Bağlantıyı test et (bakiye sorgusu, SMS gönderilmez)</button></form>
              ) : null}
              {last ? <p className="hint" style={{ marginBottom: 0 }}>Son değişiklik: {new Date(last.at!).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}{last.by ? ` · ${people.get(last.by) ?? ""}` : ""}</p> : null}
            </Panel>
          </section>
        );
      })}

      <Panel title="Kargo firması ve e-Arşiv/e-Fatura">
        <p className="hint" style={{ margin: 0 }}>Firma seçildiğinde (ör. Yurtiçi/Aras, Paraşüt/Logo/Uyumsoft) API bilgileri bu ekrana eklenecek. Şu an takip numarası elle giriliyor ve faturalar TEST olarak kesiliyor.</p>
      </Panel>
    </>
  );
}
