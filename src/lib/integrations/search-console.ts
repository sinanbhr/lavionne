/**
 * Google Search Console (OAuth 2.0, salt okunur kapsam).
 * Mülkün (ör. sc-domain:lavionne.com) erişim ve sahiplik durumunu Search Console API'den okur.
 * İzin düzeyleri: siteOwner (doğrulanmış sahip), siteFullUser, siteRestrictedUser, siteUnverifiedUser.
 */
import { cfg, loadSecrets } from "../secrets";
import { siteUrl } from "../env";

export const GSC_SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const API = "https://searchconsole.googleapis.com/webmasters/v3/sites";

export const redirectUri = () => `${siteUrl()}/admin/seo/google/donus`;
export async function gscConfigured() { await loadSecrets(); return !!(cfg("GSC_CLIENT_ID") && cfg("GSC_CLIENT_SECRET")); }
export async function gscConnected() { await loadSecrets(); return !!cfg("GSC_REFRESH_TOKEN"); }

export function authUrl(state: string) {
  const u = new URL(AUTH);
  u.searchParams.set("client_id", cfg("GSC_CLIENT_ID") ?? "");
  u.searchParams.set("redirect_uri", redirectUri());
  u.searchParams.set("response_type", "code");
  u.searchParams.set("scope", GSC_SCOPE);
  u.searchParams.set("access_type", "offline");
  u.searchParams.set("prompt", "consent");
  u.searchParams.set("include_granted_scopes", "true");
  u.searchParams.set("state", state);
  return u.toString();
}

async function token(body: Record<string, string>) {
  const r = await fetch(TOKEN, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: cfg("GSC_CLIENT_ID") ?? "", client_secret: cfg("GSC_CLIENT_SECRET") ?? "", ...body }), signal: AbortSignal.timeout(15000) });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; refresh_token?: string; error?: string; error_description?: string };
  if (!r.ok || !j.access_token) throw new Error(j.error_description || j.error || `Google yanıtı ${r.status}`);
  return j;
}

export async function exchangeCode(code: string) {
  await loadSecrets();
  const j = await token({ grant_type: "authorization_code", code, redirect_uri: redirectUri() });
  return { refreshToken: j.refresh_token ?? null, accessToken: j.access_token! };
}

/** "SITE_OWNER" / "siteOwner" → "siteowner" (iki API biçimi de desteklenir). */
export const normPerm = (p: string | null | undefined) => (p ?? "").replace(/_/g, "").toLowerCase();
export const PERM_LABEL: Record<string, string> = { siteowner: "Doğrulanmış sahip", sitefulluser: "Tam yetkili kullanıcı (sahip değil)", siterestricteduser: "Kısıtlı kullanıcı (sahip değil)", siteunverifieduser: "Doğrulanmamış kullanıcı" };

export type GscCheck = { at: string; ok: boolean; found: boolean; permission: string | null; owner: boolean; error: string | null; sites: string[] };

/** Mülkün erişim/sahiplik durumunu API'den kontrol eder. accessToken verilmezse kayıtlı yenileme anahtarı kullanılır. */
export async function checkProperty(property: string, accessToken?: string): Promise<GscCheck> {
  const at = new Date().toISOString();
  try {
    await loadSecrets();
    let tok = accessToken;
    if (!tok) {
      const rt = cfg("GSC_REFRESH_TOKEN");
      if (!rt) return { at, ok: false, found: false, permission: null, owner: false, error: "Google hesabı bağlı değil", sites: [] };
      tok = (await token({ grant_type: "refresh_token", refresh_token: rt })).access_token!;
    }
    const r = await fetch(API, { headers: { Authorization: `Bearer ${tok}` }, signal: AbortSignal.timeout(15000) });
    const j = (await r.json().catch(() => ({}))) as { siteEntry?: { siteUrl: string; permissionLevel: string }[]; error?: { message?: string } };
    if (!r.ok) return { at, ok: false, found: false, permission: null, owner: false, error: j.error?.message ?? `Search Console yanıtı ${r.status}`, sites: [] };
    const sites = (j.siteEntry ?? []).map((s) => s.siteUrl);
    const hit = (j.siteEntry ?? []).find((s) => s.siteUrl.toLowerCase() === property.toLowerCase());
    const perm = hit ? normPerm(hit.permissionLevel) : null;
    return { at, ok: true, found: !!hit, permission: perm, owner: perm === "siteowner", error: null, sites };
  } catch (e) {
    return { at, ok: false, found: false, permission: null, owner: false, error: (e as Error).message.slice(0, 300), sites: [] };
  }
}

export type GscStatus = { tone: "ok" | "warn" | "bad" | "info"; label: string; detail: string; source: "api" | "manual" | "meta" | "none" };

/** Durum özeti: API ile teyit, elle bildirim ve meta etiketi birbirinden ayrı gösterilir. */
export function gscStatus(seo: { gscMethod?: string; gscVerification?: string; gscProperty?: string; gscManual?: { at: string; method: string } | null; gscApi?: GscCheck | null }, connected: boolean): GscStatus {
  const api = seo.gscApi, prop = seo.gscProperty || "sc-domain:lavionne.com";
  if (connected && api?.ok) {
    if (api.owner) return { tone: "ok", label: "Doğrulandı (API)", detail: `${prop} · Google, bu hesabın mülkün doğrulanmış sahibi olduğunu bildiriyor`, source: "api" };
    if (api.found) return { tone: "warn", label: "Erişim var, sahip değil (API)", detail: `${prop} · ${PERM_LABEL[api.permission ?? ""] ?? api.permission}`, source: "api" };
    return { tone: "bad", label: "Mülk bulunamadı (API)", detail: `Bağlı Google hesabında ${prop} yok${api.sites.length ? ` (erişilen: ${api.sites.slice(0, 3).join(", ")})` : ""}`, source: "api" };
  }
  const apiNote = connected && api && !api.ok ? ` · Son API kontrolü başarısız: ${api.error}` : connected ? "" : " · API ile teyit edilmedi (Google hesabı bağlı değil)";
  if (seo.gscManual) return { tone: "info", label: `Elle bildirildi (${seo.gscManual.method === "meta" ? "HTML meta" : "DNS/CNAME"})`, detail: `${prop}${apiNote}`, source: "manual" };
  if (seo.gscMethod === "meta" && seo.gscVerification) return { tone: "info", label: "Meta etiketi yayında", detail: `Google tarafında "Doğrula"ya bastıktan sonra API ile teyit edin${apiNote}`, source: "meta" };
  if (seo.gscMethod === "dns") return { tone: "info", label: "DNS/CNAME yöntemi seçildi", detail: `Search Console’da doğrulandıysa "Doğrulandı olarak elle bildir"e basın veya Google ile bağlanıp teyit edin${apiNote}`, source: "none" };
  return { tone: "bad", label: "Eksik", detail: "Doğrulama yöntemi seçilmedi", source: "none" };
}
