import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { getSetting } from "@/lib/settings";
import { kurusToInput } from "@/lib/admin-action";
import { appEnv } from "@/lib/env";
import { ROLE_LABELS, ROLE_PERMISSIONS, ADMIN_MODULES } from "@/lib/rbac";
import Link from "next/link";
import { cfgSet, loadSecrets } from "@/lib/secrets";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { createStaff, saveCompany, savePaymentProvider, saveShipping, updateStaff } from "./actions";

const H = () => <input type="hidden" name="_back" value="/admin/yetkiler" />;
const set = cfgSet;
const PER = 40;

export default async function Settings({ searchParams }: { searchParams: SP }) {
  const { staff: me } = await requireStaffPage("settings");
  await loadSecrets(0);
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const aw: Prisma.AuditLogWhereInput = sp.q ? { OR: [{ action: { contains: sp.q } }, { entity: { contains: sp.q } }, { entityId: sp.q }] } : {};
  const [staff, company, shipping, checkout, payment, auditTotal, logs] = await Promise.all([
    db.staffUser.findMany({ orderBy: { createdAt: "asc" } }),
    getSetting("company"), getSetting("shipping"), getSetting("checkout"), getSetting("payment"),
    db.auditLog.count({ where: aw }),
    db.auditLog.findMany({ where: aw, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER, take: PER, include: { staff: true } }),
  ]);
  const integrations: [string, boolean, string, string?][] = [
    ["Veritabanı (PostgreSQL)", true, "Bağlı"],
    ["Oturum anahtarı (SESSION_SECRET)", set("SESSION_SECRET"), "Zorunlu"],
    ["iyzico", set("IYZICO_API_KEY", "IYZICO_SECRET_KEY"), "API anahtarı, gizli anahtar, ortam (sandbox/canlı)", "iyzico"],
    ["PayTR", set("PAYTR_MERCHANT_ID", "PAYTR_MERCHANT_KEY", "PAYTR_MERCHANT_SALT"), "Mağaza no, mağaza parolası, gizli anahtar, test/canlı modu", "paytr"],
    ["SMTP e-posta", set("SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD", "MAIL_FROM"), "Sunucu, port, kullanıcı, parola, gönderen + alan adında SPF/DKIM/DMARC", "smtp"],
    ["Netgsm SMS", set("NETGSM_USERCODE", "NETGSM_PASSWORD", "NETGSM_HEADER"), "Kullanıcı kodu, API parolası, onaylı başlık", "netgsm"],
    ["Medya depolama (S3/R2)", set("S3_BUCKET"), set("S3_BUCKET") ? "Nesne depolama" : "Yerel disk (staging için yeterli, üretimde S3/R2 önerilir)", "s3"],
    ["e-Arşiv/e-Fatura entegratörü", false, "Entegratör seçimi ve API bilgileri bekleniyor — şu an TEST faturası"],
    ["Kargo firması API", false, "Firma ve API bilgisi bekleniyor — şu an manuel takip numarası"],
    ["Google Search Console OAuth", false, "Google hesabı bekleniyor"],
    ["GA4 sunucu taraflı satış (Measurement Protocol)", set("GA4_API_SECRET"), "Measurement Protocol gizli anahtarı + SEO ekranında GA4 kimliği", "ga4"],
    ["Google Ads çevrimdışı dönüşüm dosyası", set("ADS_EXPORT_TOKEN"), "Bağlantı anahtarı (panelden üretilir) + SEO ekranında çevrimdışı dönüşüm adı", "ads"],
  ];
  return (
    <>
      <AdminHeader title="Yetkiler ve ayarlar" sp={sp} desc={`Ortam: ${appEnv()}. Entegrasyon bilgileri "Entegrasyon bilgileri" ekranından girilir ve şifreli saklanır.`} />
      <Panel title="Entegrasyon durumu" actions={<Link className="mini primary" href="/admin/yetkiler/entegrasyonlar">Bilgileri gir / düzenle</Link>}>
        <Table compact head={["Entegrasyon", "Durum", "Gerekenler", ""]} rows={integrations.map(([k, ok, n, id]) => [k, <Pill key="s" tone={ok ? "ok" : "bad"}>{ok ? "Tanımlı" : "Eksik"}</Pill>, n, id ? <Link key="l" className="mini" href={`/admin/yetkiler/entegrasyonlar#${id}`}>{ok ? "Düzenle" : "Gir"}</Link> : ""])} />
      </Panel>
      <Panel title="Ödeme sağlayıcısı">
        <form className="btnrow" action={savePaymentProvider}>
          <H />
          <select name="provider" defaultValue={payment.provider} aria-label="Ödeme sağlayıcısı"><option value="mock" disabled={appEnv() === "production"}>Test ödeme (gerçek para çekilmez)</option><option value="iyzico">iyzico</option><option value="paytr">PayTR</option></select>
          <input name="reason" placeholder="Değişiklik notu" aria-label="Değişiklik notu" style={{ flex: 1, minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} />
          <button className="mini primary">Kaydet</button>
        </form>
      </Panel>
      <Panel title="Ekip ve roller">
        <Table head={["Ad", "E-posta", "Rol", "MFA", "Son giriş", "Durum", "İşlemler"]} rows={staff.map((u) => [
          u.name, u.email,
          <form key="r" action={updateStaff} className="btnrow"><H /><input type="hidden" name="id" value={u.id} /><input type="hidden" name="op" value="role" /><select name="role" defaultValue={u.role} aria-label="Rol">{Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><button className="mini">Kaydet</button></form>,
          <Pill key="m" tone={u.mfaEnabled ? "ok" : "bad"}>{u.mfaEnabled ? "Açık" : "Kurulmadı"}</Pill>,
          u.lastLoginAt?.toLocaleString("tr-TR") ?? "—",
          <Pill key="a" tone={u.active ? "ok" : "bad"}>{u.active ? (u.lockedUntil && u.lockedUntil > new Date() ? "Kilitli" : "Aktif") : "Pasif"}</Pill>,
          <form key="o" action={updateStaff} className="btnrow"><H /><input type="hidden" name="id" value={u.id} />
            {u.id !== me.id ? <button className="mini" name="op" value="toggle">{u.active ? "Pasifleştir" : "Aktifleştir"}</button> : <small>Siz</small>}
            {u.mfaEnabled && u.id !== me.id ? <button className="mini" name="op" value="reset-mfa">MFA sıfırla</button> : null}
            {u.lockedUntil ? <button className="mini" name="op" value="unlock">Kilidi aç</button> : null}
          </form>,
        ])} />
        <details style={{ marginTop: 14 }}>
          <summary className="mini" style={{ display: "inline-flex" }}>+ Ekip üyesi ekle</summary>
          <form className="vform" action={createStaff}>
            <H />
            <div className="row2"><label>Ad soyad<input name="name" required /></label><label>E-posta<input name="email" type="email" required /></label></div>
            <div className="row2"><label>Rol<select name="role" defaultValue="SUPPORT">{Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label><label>Geçici parola (en az 14 karakter, güvenli kanaldan iletin)<input name="password" type="password" minLength={14} required autoComplete="new-password" /></label></div>
            <button className="mini primary">Oluştur</button>
          </form>
        </details>
        <h4 style={{ marginTop: 18 }}>Rol yetkileri</h4>
        <Table compact head={["Rol", "Erişebildiği modüller"]} rows={Object.entries(ROLE_PERMISSIONS).map(([r, perms]) => [ROLE_LABELS[r as keyof typeof ROLE_LABELS], ADMIN_MODULES.filter((m) => perms.includes(m.perm)).map((m) => m.label).join(", ")])} />
      </Panel>
      <div className="grid2">
        <Panel title="Şirket bilgileri (yasal metinler ve faturada kullanılır)">
          <form className="vform" action={saveCompany}>
            <H />
            <label>Ticari unvan<input name="legalName" defaultValue={company.legalName} /></label>
            <div className="row2"><label>Vergi dairesi<input name="taxOffice" defaultValue={company.taxOffice} /></label><label>VKN / TCKN<input name="taxNo" defaultValue={company.taxNo} inputMode="numeric" /></label></div>
            <div className="row2"><label>MERSİS no<input name="mersis" defaultValue={company.mersis} /></label><label>KEP adresi<input name="kep" defaultValue={company.kep} /></label></div>
            <label>Adres<textarea name="address" defaultValue={company.address} /></label>
            <label className="check"><input type="checkbox" name="showAddress" defaultChecked={company.showAddress !== false} /> Adresi sitenin alt kısmında ve İletişim sayfasında göster (yasal metinlerde her zaman yer alır)</label>
            <div className="row2"><label>Telefon<input name="phone" defaultValue={company.phone} /></label><label>E-posta<input name="email" type="email" defaultValue={company.email} /></label></div>
            <label>Yeni sipariş bildirim e-postası (boşsa yukarıdaki e-posta)<input name="orderNotifyEmail" type="email" defaultValue={company.orderNotifyEmail} /></label>
            <button className="mini primary">Kaydet</button>
          </form>
        </Panel>
        <Panel title="Kargo ve ödeme akışı">
          <form className="vform" action={saveShipping}>
            <H />
            <div className="row2"><label>Standart kargo ücreti (₺, KDV dahil)<input name="flat" defaultValue={kurusToInput(shipping.flatKurus)} /></label><label>Ücretsiz kargo eşiği (₺)<input name="freeOver" defaultValue={kurusToInput(shipping.freeOverKurus)} /></label></div>
            <label>Teslimat süresi metni<input name="estimate" defaultValue={shipping.estimate} /></label>
            <div className="row2">
              <label>Kargo firması<select name="carrier" defaultValue={shipping.carrier}><option value="manual">Manuel (takip no elle girilir)</option><option value="yurtici">Yurtiçi Kargo</option><option value="aras">Aras Kargo</option><option value="mng">MNG Kargo</option><option value="ptt">PTT Kargo</option><option value="surat">Sürat Kargo</option></select></label>
              <label>Ödeme sırasında stok rezervasyonu (dk)<input type="number" name="reservationMinutes" defaultValue={checkout.reservationMinutes} min={5} max={60} /></label>
            </div>
            <button className="mini primary">Kaydet</button>
          </form>
        </Panel>
      </div>
      <Panel title="Denetim kaydı">
        <form className="toolsrow" method="get"><input name="q" defaultValue={sp.q} placeholder="İşlem (ör. product.update), varlık veya kayıt ID" /><button className="mini primary">Ara</button></form>
        <Table head={["Tarih", "Kim", "İşlem", "Kayıt", "Gerekçe"]} rows={logs.map((l) => [l.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" }), l.staff?.name ?? l.actorType, l.action, `${l.entity}${l.entityId ? ` · ${l.entityId.slice(0, 10)}` : ""}`, l.reason ?? ""])} />
        <Pager base="/admin/yetkiler" page={page} pages={Math.ceil(auditTotal / PER)} params={{ q: sp.q }} />
      </Panel>
    </>
  );
}
