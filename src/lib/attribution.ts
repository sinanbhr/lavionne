/**
 * Trafik kaynağı (UTM / tıklama kimliği / yönlendiren site) — sipariş raporları için.
 * Tarayıcıda yalnızca çerez rızasıyla `lv_kaynak` çerezine yazılır (bkz. components/store/Attribution.tsx);
 * sunucu siparişi oluştururken bu çerezi okur ve doğrular. Kişisel veri içermez.
 */
export const ATTR_COOKIE = "lv_kaynak";

export type Attribution = {
  source?: string; medium?: string; campaign?: string; term?: string; content?: string;
  gclid?: string; gbraid?: string; wbraid?: string; fbclid?: string;
  referrer?: string; landing?: string; at?: string;
};

const KEYS: (keyof Attribution)[] = ["source", "medium", "campaign", "term", "content", "gclid", "gbraid", "wbraid", "fbclid", "referrer", "landing", "at"];
const CLICK_IDS = ["gclid", "gbraid", "wbraid", "fbclid"] as const;

/** Rastgele/zararlı değerleri ayıklar: yalnızca bilinen alanlar, makul uzunluk, kontrol karakteri yok. */
export function sanitizeAttribution(raw: unknown): Attribution | null {
  if (!raw || typeof raw !== "object") return null;
  const out: Attribution = {};
  for (const k of KEYS) {
    const v = (raw as Record<string, unknown>)[k];
    if (typeof v !== "string") continue;
    const clean = v.replace(/[\u0000-\u001f\u007f<>"]/g, "").trim().slice(0, CLICK_IDS.includes(k as never) ? 200 : 150);
    if (clean) out[k] = k === "source" || k === "medium" ? clean.toLowerCase() : clean;
  }
  return Object.keys(out).length ? out : null;
}

export function parseAttributionCookie(value: string | undefined, allowClickIds: boolean): Attribution | null {
  if (!value) return null;
  try {
    const a = sanitizeAttribution(JSON.parse(decodeURIComponent(value)));
    if (a && !allowClickIds) for (const k of CLICK_IDS) delete a[k];
    return a;
  } catch { return null; }
}

/** Açılış sayfası URL'si ve yönlendiren adresten kaynak çıkarır. Kaynak yoksa (doğrudan giriş) null. */
export function attributionFromLanding(url: URL, referrer: string, ownHost: string): Attribution | null {
  const q = url.searchParams;
  const a: Attribution = {
    source: q.get("utm_source") ?? undefined, medium: q.get("utm_medium") ?? undefined, campaign: q.get("utm_campaign") ?? undefined,
    term: q.get("utm_term") ?? undefined, content: q.get("utm_content") ?? undefined,
    gclid: q.get("gclid") ?? undefined, gbraid: q.get("gbraid") ?? undefined, wbraid: q.get("wbraid") ?? undefined, fbclid: q.get("fbclid") ?? undefined,
  };
  let refHost = "";
  try { refHost = referrer ? new URL(referrer).hostname.replace(/^www\./, "") : ""; } catch { /* geçersiz */ }
  const external = refHost && refHost !== ownHost.replace(/^www\./, "");
  if (!a.source) {
    if (a.gclid || a.gbraid || a.wbraid) { a.source = "google"; a.medium ??= "cpc"; }
    else if (a.fbclid) { a.source = refHost.includes("instagram") ? "instagram" : "facebook"; a.medium ??= "paid_social"; }
    else if (external) {
      const search = /(^|\.)(google|bing|yandex|duckduckgo|yahoo)\./.exec(refHost);
      a.source = search ? search[2] : refHost;
      a.medium = search ? "organic" : /(facebook|instagram|t\.co|twitter|x\.com|tiktok|pinterest|linkedin|youtube)/.test(refHost) ? "social" : "referral";
    }
  }
  if (!a.source) return null;
  if (external) a.referrer = refHost;
  a.landing = url.pathname.slice(0, 150);
  a.at = new Date().toISOString();
  return sanitizeAttribution(a);
}

export const CHANNELS = ["Google Ads", "Google organik", "Meta reklam", "Sosyal medya", "E-posta", "SMS", "Diğer reklam", "Diğer organik", "Yönlendirme", "Doğrudan"] as const;
export type Channel = (typeof CHANNELS)[number];

/** Kaynak/araç bilgisinden rapor kanalı. */
export function channelOf(a: Attribution | null | undefined): Channel {
  if (!a?.source) return "Doğrudan";
  const s = a.source, m = a.medium ?? "";
  const paid = /^(cpc|ppc|paid|paidsearch|paid_search|paid_social|paidsocial|cpm|display|banner|ads?)$/.test(m) || /paid/.test(m);
  if (a.gclid || a.gbraid || a.wbraid || (s === "google" && paid)) return "Google Ads";
  if (/^(facebook|instagram|meta|fb|ig)$/.test(s) && (paid || a.fbclid)) return "Meta reklam";
  if (m === "email" || m === "e-posta" || s === "newsletter" || s === "bulten") return "E-posta";
  if (m === "sms") return "SMS";
  if (paid) return "Diğer reklam";
  if (s === "google" && m === "organic") return "Google organik";
  if (m === "organic") return "Diğer organik";
  if (m === "social" || /^(facebook|instagram|tiktok|pinterest|twitter|x|linkedin|youtube)$/.test(s)) return "Sosyal medya";
  return "Yönlendirme";
}

/** GA4 `_ga` çerezinden client_id (GA1.1.123.456 → 123.456). */
export function gaClientIdFromCookie(v: string | undefined): string | null {
  const m = v ? /^GA\d\.\d\.(\d+\.\d+)$/.exec(v) : null;
  return m ? m[1]! : null;
}
