import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/session";
import { ApiForm } from "@/components/store/ApiForm";

export const metadata = { title: "İletişim izinlerim" };

export default async function ConsentsPage() {
  const c = await requireCustomer();
  const latest = async (kind: "MARKETING_EMAIL" | "MARKETING_SMS") => (await db.consentRecord.findFirst({ where: { customerId: c.id, kind }, orderBy: { createdAt: "desc" } }))?.granted ?? false;
  const [email, sms] = await Promise.all([latest("MARKETING_EMAIL"), latest("MARKETING_SMS")]);
  const history = await db.consentRecord.findMany({ where: { customerId: c.id }, orderBy: { createdAt: "desc" }, take: 20 });
  return (
    <>
      <h1 style={{ marginTop: 0 }}>İletişim izinlerim.</h1>
      <p className="muted">Sipariş ve hesap bildirimleri (işlemsel mesajlar) izinden bağımsız gönderilir. Pazarlama izinlerinizi dilediğiniz zaman değiştirebilirsiniz.</p>
      <ApiForm action="/api/account/consents" success="İzin tercihleriniz kaydedildi">
        <label className="check"><input type="checkbox" name="marketingEmail" defaultChecked={email} /> Kampanya ve bülten e-postaları</label>
        <label className="check"><input type="checkbox" name="marketingSms" defaultChecked={sms} /> Kampanya SMS&apos;leri</label>
        <button className="btn">Kaydet</button>
      </ApiForm>
      <section className="lv-card" style={{ marginTop: 20 }}>
        <h2>İzin geçmişi</h2>
        <ul className="small">{history.map((h) => <li key={h.id}>{h.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })} · {h.kind} · {h.granted ? "verildi" : "geri alındı"} · {h.source}</li>)}</ul>
      </section>
    </>
  );
}
