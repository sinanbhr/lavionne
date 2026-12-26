import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { DEFAULT_TEMPLATES, TEMPLATE_VARIABLES, renderTemplate } from "@/lib/services/templates";
import { emailConfigured, smsConfigured } from "@/lib/integrations/messaging";
import { loadSecrets } from "@/lib/secrets";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, Stat, Table, type SP } from "@/components/admin/ui";
import { retryMessage, saveTemplate, testSend } from "./actions";

const PER = 30;
const SAMPLE = { ad: "Ayşe", siparisNo: "LV-100123", tutar: "1.190 ₺", kod: "482915", link: "https://…/hesabim", takipNo: "1234567890", kargoFirmasi: "Yurtiçi Kargo", faturaNo: "LVA2026000001", urun: "Colonne Mum Seti", magaza: "LA VIONNE", slogan: "Her detay bir sanat." };
const ST: Record<string, string> = { QUEUED: "Kuyrukta", SENT: "Gönderildi", FAILED: "Hata", TEST_LOGGED: "Test kaydı", SKIPPED_NO_PROVIDER: "Sağlayıcı yok" };

export default async function Messaging({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("communication");
  await loadSecrets();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const [rows, total, log, stats] = await Promise.all([
    db.messageTemplate.findMany(),
    db.outboundMessage.count(),
    db.outboundMessage.findMany({ orderBy: { createdAt: "desc" }, skip: (page - 1) * PER, take: PER }),
    db.outboundMessage.groupBy({ by: ["status"], _count: true }),
  ]);
  const templates = DEFAULT_TEMPLATES.map((d) => {
    const r = rows.find((x) => x.key === d.key && x.channel === d.channel);
    return { ...d, subject: r ? r.subject ?? undefined : d.subject, body: r?.body ?? d.body, active: r?.active ?? true, customized: !!r };
  });
  const sel = templates.find((t) => `${t.key}:${t.channel}` === sp.sablon) ?? templates[0]!;
  const c = (s: string) => stats.find((x) => x.status === s)?._count ?? 0;
  return (
    <>
      <AdminHeader title="E-posta ve SMS" sp={sp} desc={`Değişkenler: ${TEMPLATE_VARIABLES.map((v) => `{{${v}}}`).join(" ")}`} />
      <div className="stats">
        <Stat label="E-posta (SMTP)" value={emailConfigured() ? "Bağlı" : "Bağlı değil"} />
        <Stat label="SMS (Netgsm)" value={smsConfigured() ? "Bağlı" : "Bağlı değil"} />
        <Stat label="Gönderildi" value={c("SENT")} />
        <Stat label="Hata / sağlayıcı yok" value={c("FAILED") + c("SKIPPED_NO_PROVIDER")} />
      </div>
      {!emailConfigured() ? <div className="admin-flash err" role="note">SMTP tanımlı olmadığı için e-postalar gerçekten gönderilmez; geliştirme/staging ortamında “Test kaydı” olarak işaretlenir.</div> : null}
      <div className="grid2">
        <Panel title="Şablonlar">
          <Table compact head={["Şablon", "Kanal", "Durum"]} rows={templates.map((t) => [
            <a key="n" href={`/admin/iletisim?sablon=${t.key}:${t.channel}`}>{t.name}</a>, t.channel === "EMAIL" ? "E-posta" : "SMS",
            <span key="s"><Pill tone={t.active ? "ok" : "bad"}>{t.active ? "Aktif" : "Pasif"}</Pill>{t.marketing ? <> <Pill>Ticari</Pill></> : null}{t.customized ? <> <Pill>Düzenlendi</Pill></> : null}</span>,
          ])} />
        </Panel>
        <Panel title={`Düzenle: ${sel.name}`}>
          <form className="vform" action={saveTemplate}>
            <input type="hidden" name="_back" value="/admin/iletisim" /><input type="hidden" name="key" value={sel.key} /><input type="hidden" name="channel" value={sel.channel} />
            {sel.channel === "EMAIL" ? <label>Konu<input name="subject" defaultValue={sel.subject} /></label> : null}
            <label>İçerik<textarea name="body" defaultValue={sel.body} style={{ minHeight: 180 }} /></label>
            <label className="check"><input type="checkbox" name="active" defaultChecked={sel.active} /> Aktif</label>
            <button className="mini primary">Kaydet</button>
          </form>
          <h4 style={{ marginTop: 16 }}>Önizleme {sel.channel === "EMAIL" ? <a className="mini" href={`/admin/iletisim-onizleme?anahtar=${sel.key}`} target="_blank" rel="noopener">Görsel e-postayı aç ↗︎</a> : null}</h4>
          <div className="snippet">{sel.subject ? <strong>{renderTemplate(sel.subject, SAMPLE)}</strong> : null}<p style={{ whiteSpace: "pre-wrap" }}>{renderTemplate(sel.body, SAMPLE)}</p></div>
          <form className="btnrow" action={testSend} style={{ marginTop: 10 }}>
            <input type="hidden" name="_back" value="/admin/iletisim" /><input type="hidden" name="key" value={sel.key} /><input type="hidden" name="channel" value={sel.channel} />
            {sel.channel === "SMS" ? <input name="phone" placeholder="05xx xxx xx xx" aria-label="Test telefonu" style={{ minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} /> : null}
            <button className="mini">{sel.channel === "EMAIL" ? "Kendime test e-postası gönder" : "Test SMS gönder"}</button>
          </form>
        </Panel>
      </div>
      <Panel title="Gönderim kaydı">
        <Table head={["Tarih", "Kanal", "Şablon", "Alıcı", "Durum", ""]} rows={log.map((m) => [
          m.createdAt.toLocaleString("tr-TR"), m.channel, m.templateKey, m.to,
          <span key="s"><Pill tone={m.status === "SENT" ? "ok" : m.status === "FAILED" ? "bad" : undefined}>{ST[m.status] ?? m.status}</Pill>{m.error ? <><br /><small>{m.error.slice(0, 120)}</small></> : null}</span>,
          m.status === "FAILED" || m.status === "SKIPPED_NO_PROVIDER" ? <form key="r" action={retryMessage}><input type="hidden" name="_back" value="/admin/iletisim" /><input type="hidden" name="id" value={m.id} /><button className="mini">Yeniden dene</button></form> : null,
        ])} />
        <Pager base="/admin/iletisim" page={page} pages={Math.ceil(total / PER)} />
      </Panel>
    </>
  );
}
