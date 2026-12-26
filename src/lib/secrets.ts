/**
 * Entegrasyon bilgileri (SMTP, PayTR, iyzico, Netgsm, GA4, Ads, S3).
 * - Yönetim panelinden girilir; veritabanında AES-256-GCM ile şifreli saklanır (anahtar sunucudaki SESSION_SECRET'ten türetilir).
 * - Panelde girilen değer, sunucu ortam değişkeninden önce gelir; panel boşsa ortam değişkeni kullanılır.
 * - Gizli alanlar panele hiçbir zaman geri yazdırılmaz; yalnızca "kayıtlı" bilgisi ve son 2 karakter gösterilir.
 * - Web sunucusu ve iş kuyruğu ayrı süreçlerdir: önbellek 15 sn'de bir tazelenir.
 */
import { db } from "./db";
import { decrypt, encrypt } from "./crypto";

export type FieldKind = "text" | "secret" | "select";
export type IntegrationField = {
  name: string; label: string; kind: FieldKind; required?: boolean;
  placeholder?: string; help?: string; options?: [string, string][];
};
export type IntegrationGroup = { id: string; title: string; desc: string; fields: IntegrationField[] };

export const INTEGRATION_GROUPS: IntegrationGroup[] = [
  {
    id: "smtp", title: "E-posta (SMTP)",
    desc: "Sipariş, doğrulama ve şifre e-postaları bu hesaptan gönderilir. Alan adındaki SPF/DKIM kayıtları bu sunucuyu kapsamalıdır.",
    fields: [
      { name: "SMTP_HOST", label: "SMTP sunucusu", kind: "text", required: true, placeholder: "smtp.lavionne.com" },
      { name: "SMTP_PORT", label: "Bağlantı", kind: "select", options: [["587", "587 · STARTTLS (önerilen)"], ["465", "465 · SSL"], ["25", "25 · STARTTLS"]] },
      { name: "SMTP_TLS", label: "Şifreleme", kind: "select", options: [["required", "Şifreli bağlantı (önerilen)"], ["none", "Şifresiz (yalnızca sağlayıcı TLS sunmuyorsa)"]], help: "Şifresizde parola ve e-postalar internette açık metin gider. Sağlayıcı TLS desteği verdiğinde şifreliye dönün." },
      { name: "SMTP_USER", label: "Kullanıcı adı (e-posta adresi)", kind: "text", required: true, placeholder: "info@lavionne.com" },
      { name: "SMTP_PASSWORD", label: "E-posta parolası", kind: "secret", required: true },
      { name: "MAIL_FROM", label: "Gönderen", kind: "text", required: true, placeholder: "LA VIONNE <info@lavionne.com>", help: "Kullanıcı adıyla aynı adres olmalı." },
      { name: "SMTP_TLS_SERVERNAME", label: "Sertifika sunucu adı (isteğe bağlı)", kind: "text", placeholder: "Boş bırakın", help: "Yalnızca test, sertifika adı uyuşmazlığı hatası verirse sağlayıcının verdiği sunucu adını yazın." },
    ],
  },
  {
    id: "paytr", title: "PayTR ödeme",
    desc: "PayTR Mağaza Paneli → Bilgi sayfasındaki mağaza no, anahtar ve gizli anahtar.",
    fields: [
      { name: "PAYTR_MERCHANT_ID", label: "Mağaza no (merchant_id)", kind: "text", required: true },
      { name: "PAYTR_MERCHANT_KEY", label: "Mağaza parolası (merchant_key)", kind: "secret", required: true },
      { name: "PAYTR_MERCHANT_SALT", label: "Mağaza gizli anahtarı (merchant_salt)", kind: "secret", required: true },
      { name: "PAYTR_TEST_MODE", label: "Mod", kind: "select", options: [["1", "Test (gerçek para çekilmez)"], ["0", "Canlı (gerçek ödeme)"]] },
    ],
  },
  {
    id: "iyzico", title: "iyzico ödeme (yedek)",
    desc: "Yalnızca iyzico kullanılacaksa doldurun.",
    fields: [
      { name: "IYZICO_API_KEY", label: "API anahtarı", kind: "secret", required: true },
      { name: "IYZICO_SECRET_KEY", label: "Gizli anahtar", kind: "secret", required: true },
      { name: "IYZICO_BASE_URL", label: "Ortam", kind: "select", options: [["https://sandbox-api.iyzipay.com", "Sandbox (test)"], ["https://api.iyzipay.com", "Canlı"]] },
    ],
  },
  {
    id: "netgsm", title: "SMS (Netgsm)",
    desc: "Netgsm abone numarası, API alt kullanıcı parolası ve onaylı mesaj başlığı.",
    fields: [
      { name: "NETGSM_USERCODE", label: "Kullanıcı kodu", kind: "text", required: true, placeholder: "850xxxxxxx" },
      { name: "NETGSM_PASSWORD", label: "API parolası", kind: "secret", required: true },
      { name: "NETGSM_HEADER", label: "Mesaj başlığı", kind: "text", required: true, placeholder: "LAVIONNE" },
      { name: "NETGSM_ADMIN_PHONE_1", label: "Yeni sipariş SMS'i · 1. telefon", kind: "text", placeholder: "05xx xxx xx xx", help: "Her yeni (ödenmiş) siparişte bu numaraya \"yeni sipariş\" SMS'i gider. Boş bırakılırsa gönderilmez." },
      { name: "NETGSM_ADMIN_PHONE_2", label: "Yeni sipariş SMS'i · 2. telefon", kind: "text", placeholder: "05xx xxx xx xx" },
    ],
  },
  {
    id: "ga4", title: "Google Analytics 4 (sunucu taraflı satış)",
    desc: "GA4 → Yönetici → Veri akışları → Measurement Protocol API gizli anahtarları. GA4 kimliği (G-…) SEO yönetimi ekranına girilir.",
    fields: [{ name: "GA4_API_SECRET", label: "Measurement Protocol gizli anahtarı", kind: "secret", required: true }],
  },
  {
    id: "gsc", title: "Google Search Console (OAuth)",
    desc: "Google Cloud → API'ler ve Hizmetler → Kimlik bilgileri → OAuth istemci kimliği (Web uygulaması). Yetkili yönlendirme adresi: <site>/admin/seo/google/donus. Kaydettikten sonra SEO yönetimi → \"Google ile bağlan\" düğmesine basın.",
    fields: [
      { name: "GSC_CLIENT_ID", label: "OAuth istemci kimliği", kind: "text", required: true, placeholder: "…apps.googleusercontent.com" },
      { name: "GSC_CLIENT_SECRET", label: "OAuth istemci gizli anahtarı", kind: "secret", required: true },
    ],
  },
  {
    id: "ads", title: "Google Ads çevrimdışı dönüşüm bağlantısı",
    desc: "Zamanlanmış yükleme için gizli bağlantı anahtarı. \"Yeni anahtar üret\" ile oluşturun; bağlantıyı Google Ads'e yapıştırın.",
    fields: [{ name: "ADS_EXPORT_TOKEN", label: "Bağlantı anahtarı (en az 24 karakter)", kind: "secret", required: true }],
  },
  {
    id: "s3", title: "Medya depolama (S3 / Cloudflare R2)",
    desc: "Boşsa görseller sunucu diskinde tutulur (staging için yeterli).",
    fields: [
      { name: "S3_BUCKET", label: "Bucket", kind: "text", required: true },
      { name: "S3_REGION", label: "Bölge", kind: "text", placeholder: "auto" },
      { name: "S3_ENDPOINT", label: "Endpoint", kind: "text", placeholder: "https://<hesap>.r2.cloudflarestorage.com" },
      { name: "S3_ACCESS_KEY_ID", label: "Erişim anahtarı", kind: "text", required: true },
      { name: "S3_SECRET_ACCESS_KEY", label: "Gizli erişim anahtarı", kind: "secret", required: true },
      { name: "MEDIA_PUBLIC_URL", label: "Genel adres", kind: "text", required: true, placeholder: "https://medya.lavionne.com" },
    ],
  },
];

/** Panelde gösterilmeyen, yalnızca sistemin yazdığı gizli değerler (ör. OAuth yenileme anahtarı). */
const INTERNAL_FIELDS: IntegrationField[] = [{ name: "GSC_REFRESH_TOKEN", label: "Search Console yenileme anahtarı", kind: "secret" }];
export const ALL_FIELDS = new Map([...INTEGRATION_GROUPS.flatMap((g) => g.fields), ...INTERNAL_FIELDS].map((f) => [f.name, f] as const));
const ROW_KEY = "integrations_enc";

type Stored = Record<string, { c: string; at: string; by?: string | null }>;
type Cache = { values: Record<string, string>; meta: Record<string, { at: string; by?: string | null }>; at: number; broken: string[] };
const g = globalThis as unknown as { __lvSecrets?: Cache };

function seal(name: string, value: string) { return encrypt(`${name}\n${value}`); }
function open(name: string, c: string): string {
  const plain = decrypt(c);
  const i = plain.indexOf("\n");
  if (i < 0 || plain.slice(0, i) !== name) throw new Error("Anahtar adı uyuşmuyor");
  return plain.slice(i + 1);
}

async function readStored(): Promise<Stored> {
  const row = await db.setting.findUnique({ where: { key: ROW_KEY } });
  return ((row?.value as Stored | null) ?? {}) as Stored;
}

/** Panelde kayıtlı değerleri çözer ve önbelleğe alır. */
export async function loadSecrets(maxAgeMs = 15_000): Promise<void> {
  const c = g.__lvSecrets;
  if (c && Date.now() - c.at < maxAgeMs) return;
  try {
    const stored = await readStored();
    const values: Record<string, string> = {}; const meta: Cache["meta"] = {}; const broken: string[] = [];
    for (const [name, v] of Object.entries(stored)) {
      if (!ALL_FIELDS.has(name)) continue;
      try { values[name] = open(name, v.c); meta[name] = { at: v.at, by: v.by }; } catch { broken.push(name); }
    }
    g.__lvSecrets = { values, meta, at: Date.now(), broken };
  } catch (e) {
    // Veritabanı geçici olarak erişilemezse eski değerlerle devam edilir.
    if (!c) g.__lvSecrets = { values: {}, meta: {}, at: Date.now(), broken: [] };
    console.error("Entegrasyon ayarları okunamadı:", (e as Error).message);
  }
}

export function invalidateSecrets() { if (g.__lvSecrets) g.__lvSecrets.at = 0; }

/** Değer: önce panel, sonra sunucu ortam değişkeni. (Önce loadSecrets çağrılmalı.) */
export function cfg(name: string): string | undefined {
  return g.__lvSecrets?.values[name] || process.env[name] || undefined;
}
export const cfgSet = (...names: string[]) => names.every((n) => !!cfg(n));

export type FieldState = { source: "panel" | "env" | "none"; hint?: string; value?: string; at?: string; by?: string | null; broken?: boolean };

/** Panelde gösterim için durum: gizli alanların değeri asla döndürülmez. */
export async function fieldStates(): Promise<Record<string, FieldState>> {
  await loadSecrets(0);
  const c = g.__lvSecrets!;
  const out: Record<string, FieldState> = {};
  for (const [name, f] of ALL_FIELDS) {
    const panel = c.values[name]; const env = process.env[name];
    const source = panel ? "panel" : env ? "env" : "none";
    const v = panel || env || "";
    out[name] = {
      source, at: c.meta[name]?.at, by: c.meta[name]?.by, broken: c.broken.includes(name),
      ...(f.kind === "secret" ? { hint: v ? `••••${v.length > 8 ? v.slice(-2) : ""}` : undefined } : { value: v || undefined }),
    };
  }
  return out;
}

/**
 * Değerleri kaydeder. `undefined` = dokunma, "" = panel değerini sil (ortam değişkenine döner).
 * Döner: değişen alan adları (değerler değil).
 */
export async function saveSecrets(changes: Record<string, string | undefined>, staffId: string): Promise<string[]> {
  const changed: string[] = [];
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`select pg_advisory_xact_lock(84211)`;
    const row = await tx.setting.findUnique({ where: { key: ROW_KEY } });
    const stored: Stored = { ...(((row?.value as Stored | null) ?? {}) as Stored) };
    const now = new Date().toISOString();
    for (const [name, v] of Object.entries(changes)) {
      if (v === undefined || !ALL_FIELDS.has(name)) continue;
      const prev = stored[name] ? (() => { try { return open(name, stored[name]!.c); } catch { return null; } })() : null;
      if (v === "") { if (stored[name]) { delete stored[name]; changed.push(name); } continue; }
      if (prev === v) continue;
      stored[name] = { c: seal(name, v), at: now, by: staffId };
      changed.push(name);
    }
    await tx.setting.upsert({ where: { key: ROW_KEY }, create: { key: ROW_KEY, value: stored }, update: { value: stored } });
  });
  invalidateSecrets();
  return changed;
}

/** Test yardımcı: önbelleği doğrudan sıfırlar. */
export function __resetSecretsCache() { delete g.__lvSecrets; }
