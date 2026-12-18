"use server";
import { adminAction, bool, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { decrypt, randomToken, verifyTotp } from "@/lib/crypto";
import { rateLimit } from "@/lib/rate-limit";
import { UserError } from "@/lib/errors";
import { mfaRequired } from "@/lib/admin-auth";
import { appEnv, siteUrl } from "@/lib/env";
import { ALL_FIELDS, INTEGRATION_GROUPS, cfg, loadSecrets, saveSecrets } from "@/lib/secrets";
import { smtpTransport } from "@/lib/integrations/messaging";
import type { StaffContext } from "@/lib/session";

/** Entegrasyon bilgileri yalnızca işletme sahibi tarafından, her kayıtta doğrulama koduyla değiştirilebilir. */
async function stepUp(fd: FormData, { staff }: StaffContext) {
  if (staff.role !== "OWNER") throw new UserError("Entegrasyon bilgilerini yalnızca işletme sahibi değiştirebilir");
  if (!staff.mfaEnabled || !staff.mfaSecret) {
    if (mfaRequired()) throw new UserError("Önce iki adımlı doğrulamayı (MFA) kurun");
    return;
  }
  const rl = await rateLimit(`integ-mfa:${staff.id}`, 6, 600);
  if (!rl.ok) throw new UserError("Çok fazla deneme. Birkaç dakika sonra tekrar deneyin.");
  if (!verifyTotp(decrypt(staff.mfaSecret), str(fd, "mfa"))) throw new UserError("Doğrulama kodu hatalı (Authenticator uygulamasındaki 6 haneli kod)");
}

const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$|^\d{1,3}(\.\d{1,3}){3}$/i;
const EMAIL = /[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+/;

function validate(name: string, v: string) {
  if (v.length > 500 || /[\r\n]/.test(v)) throw new UserError(`${ALL_FIELDS.get(name)?.label}: geçersiz değer`);
  const f = ALL_FIELDS.get(name)!;
  if (f.kind === "select" && v && !f.options!.some(([o]) => o === v)) throw new UserError(`${f.label}: geçersiz seçim`);
  if ((name === "SMTP_HOST" || name === "SMTP_TLS_SERVERNAME") && v && !HOST.test(v)) throw new UserError(`${f.label}: sunucu adı geçersiz`);
  if (name === "SMTP_USER" && v && !EMAIL.test(v)) throw new UserError("Kullanıcı adı e-posta adresi olmalı");
  if (name === "MAIL_FROM" && v && !EMAIL.test(v)) throw new UserError("Gönderen bir e-posta adresi içermeli, ör. LA VIONNE <info@lavionne.com>");
  if (name === "PAYTR_MERCHANT_ID" && v && !/^\d{4,10}$/.test(v)) throw new UserError("PayTR mağaza no yalnızca rakamlardan oluşur");
  if (name === "NETGSM_HEADER" && v && v.length > 11) throw new UserError("SMS başlığı en fazla 11 karakter");
  if (name === "ADS_EXPORT_TOKEN" && v && v.length < 24) throw new UserError("Bağlantı anahtarı en az 24 karakter olmalı");
  if ((name === "S3_ENDPOINT" || name === "MEDIA_PUBLIC_URL") && v && !/^https:\/\/[^\s]+$/.test(v)) throw new UserError(`${f.label} https:// ile başlamalı`);
}

export const saveIntegration = adminAction("settings", async (fd, ctx) => {
  await stepUp(fd, ctx);
  const group = INTEGRATION_GROUPS.find((g) => g.id === str(fd, "group"));
  if (!group) throw new UserError("Geçersiz entegrasyon");
  const changes: Record<string, string | undefined> = {};
  for (const f of group.fields) {
    const raw = str(fd, f.name);
    if (f.kind === "secret") {
      if (bool(fd, `sil_${f.name}`)) changes[f.name] = "";
      else if (raw) changes[f.name] = raw;
    } else changes[f.name] = raw;
    if (changes[f.name]) validate(f.name, changes[f.name]!);
  }
  if (group.id === "ads" && str(fd, "op") === "uret") changes.ADS_EXPORT_TOKEN = randomToken(32);
  if (group.id === "paytr" && changes.PAYTR_TEST_MODE === "0" && cfg("PAYTR_TEST_MODE") !== "0" && !bool(fd, "canli_onay")) {
    throw new UserError("Canlı moda geçmek için \"gerçek ödeme alınacağını onaylıyorum\" kutusunu işaretleyin");
  }
  if (group.id === "smtp" && changes.SMTP_TLS === "none" && cfg("SMTP_TLS") !== "none" && !bool(fd, "sifresiz_onay")) {
    throw new UserError("Şifresiz SMTP için \"parolanın açık metin gideceğini biliyorum\" kutusunu işaretleyin");
  }
  const changed = await saveSecrets(changes, ctx.staff.id);
  await audit({ staffId: ctx.staff.id, action: "integration.update", entity: "Integration", entityId: group.id, after: { changed }, reason: "Değerler şifreli saklanır; kayda yazılmaz" });
  await loadSecrets(0);
  return changed.length ? `${group.title}: ${changed.length} alan kaydedildi (şifreli)` : `${group.title}: değişiklik yok`;
});

export const testSmtp = adminAction("settings", async (fd, { staff }) => {
  if (staff.role !== "OWNER") throw new UserError("Yalnızca işletme sahibi test edebilir");
  const rl = await rateLimit(`integ-test:${staff.id}`, 10, 600);
  if (!rl.ok) throw new UserError("Çok fazla test. Birkaç dakika sonra tekrar deneyin.");
  await loadSecrets(0);
  if (!cfg("SMTP_HOST") || !cfg("MAIL_FROM")) throw new UserError("Önce SMTP bilgilerini kaydedin");
  const to = str(fd, "to");
  if (!to) throw new UserError("Test e-postasının gideceği adresi yazın (ör. kendi Gmail adresiniz)");
  if (!EMAIL.test(to)) throw new UserError("Test alıcısı geçersiz");
  const t = smtpTransport();
  try {
    await t.verify();
    const info = await t.sendMail({
      from: cfg("MAIL_FROM"), to,
      subject: "LA VIONNE · SMTP testi",
      text: `Bu e-posta yönetim panelindeki SMTP testi ile gönderildi.\nOrtam: ${appEnv()} · ${siteUrl()}\nHer detay bir sanat.`,
      html: `<p>Bu e-posta yönetim panelindeki SMTP testi ile gönderildi.</p><p>Ortam: ${appEnv()} · ${siteUrl()}</p><p><em>Her detay bir sanat.</em></p>`,
    });
    await audit({ staffId: staff.id, action: "integration.test", entity: "Integration", entityId: "smtp", after: { ok: true, to } });
    return `SMTP çalışıyor. Test e-postası ${to} adresine gönderildi (${String(info.response ?? "").slice(0, 60)}). Gelen kutusu ve spam klasörünü kontrol edin.`;
  } catch (e) {
    const err = e as Error & { code?: string; responseCode?: number };
    await audit({ staffId: staff.id, action: "integration.test", entity: "Integration", entityId: "smtp", after: { ok: false, code: err.code ?? null } });
    throw new UserError(`SMTP bağlantısı başarısız: ${smtpHint(err)}`);
  } finally { t.close(); }
});

function smtpHint(e: Error & { code?: string; responseCode?: number; command?: string }): string {
  const m = (e.message ?? "").replace(/\s+/g, " ").slice(0, 180);
  const raw = ` [Ayrıntı: ${e.code ?? "-"}${e.responseCode ? ` ${e.responseCode}` : ""} · ${m}]`;
  if (e.code === "EAUTH" || e.responseCode === 535) return "kullanıcı adı veya parola hatalı." + raw;
  if (e.code === "EDNS" || /ENOTFOUND|EAI_AGAIN/.test(m)) return "sunucu adı bulunamadı. SMTP sunucusu adını kontrol edin." + raw;
  if (/altnames|certificate|self.signed|CERT_/i.test(m)) return "sunucunun SSL sertifikası bu adla eşleşmiyor. Sağlayıcının sertifikadaki sunucu adını \"Sertifika sunucu adı\" alanına yazın." + raw;
  if (/STARTTLS/i.test(m)) return "sunucu şifreli bağlantı (STARTTLS) sunmuyor. Önce 465 · SSL deneyin; o da olmazsa sağlayıcı TLS desteklemiyordur (Şifreleme: Şifresiz)." + raw;
  if (/secure TLS connection|wrong version number|ECONNRESET/i.test(m)) return "şifreli bağlantı kurulamadı; bu portta sunucu şifresiz konuşuyor. Sağlayıcı TLS desteklemiyorsa 587 + Şifreleme: Şifresiz seçin." + raw;
  if (e.code === "ETIMEDOUT" || e.code === "ECONNECTION" || /ECONNREFUSED|timeout/i.test(m)) return "sunucuya ulaşılamadı (port kapalı veya sunucu çıkışı engelliyor olabilir)." + raw;
  if (e.code === "EENVELOPE" || e.responseCode === 553 || e.responseCode === 550) return "gönderen adresi reddedildi; gönderen, kullanıcı adıyla aynı adres olmalı." + raw;
  return (m || "bilinmeyen hata") + raw;
}

export const testNetgsm = adminAction("settings", async (_fd, { staff }) => {
  if (staff.role !== "OWNER") throw new UserError("Yalnızca işletme sahibi test edebilir");
  const rl = await rateLimit(`integ-test:${staff.id}`, 10, 600);
  if (!rl.ok) throw new UserError("Çok fazla test. Birkaç dakika sonra tekrar deneyin.");
  await loadSecrets(0);
  if (!cfg("NETGSM_USERCODE") || !cfg("NETGSM_PASSWORD")) throw new UserError("Önce Netgsm bilgilerini kaydedin");
  // Netgsm bakiye sorgusu (SMS göndermez): POST https://api.netgsm.com.tr/balance {usercode, password, stip}
  let data: Record<string, unknown> = {};
  try {
    const res = await fetch("https://api.netgsm.com.tr/balance", {
      method: "POST", headers: { "Content-Type": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15_000),
      body: JSON.stringify({ usercode: cfg("NETGSM_USERCODE"), password: cfg("NETGSM_PASSWORD"), stip: 2 }),
    });
    data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    const ok = res.ok && data.balance !== undefined;
    await audit({ staffId: staff.id, action: "integration.test", entity: "Integration", entityId: "netgsm", after: { ok, code: data.code ?? null } });
    if (ok) return `Netgsm bağlantısı çalışıyor. Kredi bakiyesi: ${String(data.balance)}`;
  } catch (e) {
    throw new UserError(`Netgsm'e ulaşılamadı: ${(e as Error).message.slice(0, 100)}`);
  }
  const code = String(data.code ?? "");
  throw new UserError(code === "30" ? "Netgsm: kullanıcı kodu/parola hatalı veya API erişim izni (IP kısıtı) yok (30)" : `Netgsm yanıtı: ${code} ${String(data.description ?? "")}`.trim());
});

