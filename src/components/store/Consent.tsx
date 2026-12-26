"use client";
import Link from "next/link";
import Script from "next/script";
import { useCallback, useEffect, useRef, useState } from "react";
import { useStore } from "./StoreProvider";
import type { WelcomeConfig } from "./types";

type Consent = { v: string; at: string; functional: boolean; analytics: boolean; marketing: boolean };
const COOKIE = "lv_consent";

function readConsent(version: string, reconsentDays: number): Consent | null {
  const raw = document.cookie.split("; ").find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!raw) return null;
  try {
    const c = JSON.parse(decodeURIComponent(raw)) as Consent;
    if (c.v !== version) return null;
    if (Date.now() - new Date(c.at).getTime() > reconsentDays * 864e5) return null;
    return c;
  } catch { return null; }
}

declare global { interface Window { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void; __lvGtm?: boolean; __lvGa4?: string; __lvAds?: string; __lvTagsReady?: boolean; __lvQ?: [string, Record<string, unknown>][]; __lvFlush?: () => void } }

/** Çerez bandı + tercih diyaloğu + karşılama pop-up'ı (aynı anda açılmaz) + izne bağlı analitik. */
export function ConsentAndWelcome({ version, reconsentDays, welcome, ga4Id, gtmId, adsId = "" }: { version: string; reconsentDays: number; welcome: WelcomeConfig; ga4Id: string; gtmId: string; adsId?: string }) {
  const { toast } = useStore();
  const [consent, setConsent] = useState<Consent | null | undefined>(undefined);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const [prefs, setPrefs] = useState({ functional: false, analytics: false, marketing: false });

  useEffect(() => {
    const c = readConsent(version, reconsentDays);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setConsent(c);
    if (c) setPrefs({ functional: c.functional, analytics: c.analytics, marketing: c.marketing });
    const open = () => setPrefsOpen(true);
    window.addEventListener("lv:cookie-preferences", open);
    return () => window.removeEventListener("lv:cookie-preferences", open);
  }, [version, reconsentDays]);

  const choose = useCallback(async (functional: boolean, analytics: boolean, marketing: boolean) => {
    const c: Consent = { v: version, at: new Date().toISOString(), functional, analytics, marketing };
    document.cookie = `${COOKIE}=${encodeURIComponent(JSON.stringify(c))}; path=/; max-age=${reconsentDays * 86400}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
    setConsent(c); setPrefs({ functional, analytics, marketing }); setPrefsOpen(false);
    fetch("/api/consent", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(c) }).catch(() => {});
    window.dispatchEvent(new Event("lv:consent"));
    if (window.gtag) window.gtag("consent", "update", { analytics_storage: analytics ? "granted" : "denied", ad_storage: marketing ? "granted" : "denied", ad_user_data: marketing ? "granted" : "denied", ad_personalization: marketing ? "granted" : "denied" });
    toast("Çerez tercihleriniz kaydedildi.", "success");
  }, [version, reconsentDays, toast]);

  // Karşılama: çerez kararı verildikten sonra, sıklık ve yayın aralığına göre
  useEffect(() => {
    if (!consent || !welcome.active || prefsOpen) return;
    const now = Date.now();
    if (welcome.startsAt && new Date(welcome.startsAt).getTime() > now) return;
    if (welcome.endsAt && new Date(welcome.endsAt).getTime() < now) return;
    const last = Number(localStorage.getItem("lv_welcome_seen") ?? 0);
    if (now - last < welcome.frequencyDays * 864e5) return;
    // Ödeme, sepet ve hesap ekranlarında satın almayı bölmesin
    const t = setTimeout(() => { if (!/^\/(odeme|sepetim|hesabim)(\/|$)/.test(window.location.pathname)) setWelcomeOpen(true); }, welcome.delaySec * 1000);
    return () => clearTimeout(t);
  }, [consent, welcome, prefsOpen]);

  const dialogOpen = prefsOpen || welcomeOpen;
  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (dialogOpen && !d.open) d.showModal();
    if (!dialogOpen && d.open) d.close();
  }, [dialogOpen]);

  function closeWelcome() {
    localStorage.setItem("lv_welcome_seen", String(Date.now()));
    setWelcomeOpen(false);
  }

  const safeHref = welcome.href.startsWith("/") && !welcome.href.startsWith("//") ? welcome.href : "/urunler";

  return (
    <>
      {consent === null && !prefsOpen ? (
        <section className="v6-cookie" aria-label="Çerez tercihleri">
          <div className="v6-cookiehead">
            <span className="v6-symbol" aria-hidden="true">◉</span>
            <div><div className="eyebrow">GİZLİLİK &amp; TERCİHLER</div><h3>Deneyiminiz, sizin kontrolünüzde.</h3></div>
          </div>
          <p>Mağazanın çalışması için gerekli teknolojileri kullanıyoruz. Analitik ve pazarlama gibi isteğe bağlı çerezleri ancak tercihinize göre etkinleştiririz. Reddetseniz de alışverişe devam edebilirsiniz.</p>
          <Link className="v6-text" href="/sayfa/cerez-politikasi">Çerez politikasını incele ↗︎</Link>
          <div className="v6-actions">
            <button className="v6-action" onClick={() => choose(false, false, false)}>Tümünü reddet</button>
            <button className="v6-action" onClick={() => setPrefsOpen(true)}>Tercihler</button>
            <button className="v6-action" onClick={() => choose(true, true, true)}>Tümünü kabul et</button>
          </div>
        </section>
      ) : null}

      <dialog ref={dialog} className={`v6-dialog${welcomeOpen && !prefsOpen ? " v6-welcome" : ""}`} aria-labelledby="v6DialogTitle" onCancel={(e) => { e.preventDefault(); if (prefsOpen) setPrefsOpen(false); else closeWelcome(); }}>
        {prefsOpen ? (
          <div className="v6-inner">
            <div className="v6-head">
              <div><div className="eyebrow">LAVIONNE / GİZLİLİK</div><h2 id="v6DialogTitle">Çerez tercihleri</h2></div>
              <button className="v6-x" aria-label="Kapat" onClick={() => setPrefsOpen(false)}>×</button>
            </div>
            <p>İsteğe bağlı teknolojileri ayrı ayrı yönetebilirsiniz. Tercihinizi dilediğiniz zaman değiştirebilirsiniz.</p>
            <div className="v6-pref"><div><strong>Zorunlu</strong><small>Sepet, oturum ve güvenlik gibi temel işlemler.</small></div><input type="checkbox" checked disabled aria-label="Zorunlu, her zaman aktif" /></div>
            {([["functional", "İşlevsel", "İsteğe bağlı kişiselleştirme ve deneyim tercihleri."], ["analytics", "Analitik", "Ziyaret ve performans ölçümü."], ["marketing", "Pazarlama", "Reklam ölçümü ve kişiselleştirme."]] as const).map(([k, t, d]) => (
              <label className="v6-pref" key={k}><div><strong>{t}</strong><small>{d}</small></div><input type="checkbox" checked={prefs[k]} onChange={(e) => setPrefs((p) => ({ ...p, [k]: e.target.checked }))} /></label>
            ))}
            <button className="btn" onClick={() => choose(prefs.functional, prefs.analytics, prefs.marketing)}>Seçimlerimi kaydet ↗︎</button>
            <div className="v6-actions" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))" }}>
              <button className="v6-action" onClick={() => choose(false, false, false)}>Tümünü reddet</button>
              <button className="v6-action" onClick={() => choose(true, true, true)}>Tümünü kabul et</button>
            </div>
            <Link className="v6-text" href="/sayfa/cerez-politikasi">Çerez politikası ↗︎</Link>
          </div>
        ) : welcomeOpen ? (
          <div className="v6-welcome-grid">
            <button className="v6-x" aria-label="Karşılama mesajını kapat" onClick={closeWelcome}>×</button>
            <div className="v6-welcome-image"><img src={welcome.image} alt="Lavionne dekoratif ürün koleksiyonu" /></div>
            <div className="v6-welcome-copy">
              <div className="eyebrow">{welcome.eyebrow}</div>
              <h2 id="v6DialogTitle">{welcome.title}</h2>
              <p>{welcome.text}</p>
              <Link className="btn" href={safeHref} onClick={closeWelcome}>{welcome.cta} <span>↗︎</span></Link>
              <button className="v6-text" onClick={closeWelcome}>Kapat</button>
            </div>
          </div>
        ) : null}
      </dialog>

      {/* Google etiketleri: yalnızca açık rıza ile ve TEK betik içinde sırayla yüklenir:
          1) Consent Mode v2 varsayılanları  2) gtag('js') + GA4/Ads yapılandırması  3) gtag.js (bir kez)  4) GTM  5) bekleyen olaylar.
          Böylece yapılandırma her zaman olaylardan önce çalışır; olaylar kuyruktan sırayla gönderilir (ertelenen isabet olmaz). */}
      {consent && (consent.analytics || consent.marketing) && (ga4Id || adsId || gtmId) ? (
        <Script id="lv-google-tags" strategy="afterInteractive">{tagLoader(consent, ga4Id, adsId, gtmId)}</Script>
      ) : null}
    </>
  );
}

export type GaEvent = "view_item_list" | "select_item" | "view_item" | "add_to_cart" | "remove_from_cart" | "view_cart" | "begin_checkout" | "add_shipping_info" | "add_payment_info" | "purchase" | "refund";

function send(name: GaEvent, params: Record<string, unknown>) {
  // Her olay TEK yoldan gider: sitenin GA4 etiketi varsa gtag (yalnızca GA4 hedefine, Ads'e e-ticaret olayı gitmez);
  // yalnızca GTM kuruluysa standart GA4 e-ticaret dataLayer biçimi. İkisi birden gönderilmez (mükerrer sayım olmaz).
  if (window.__lvGa4 && window.gtag) window.gtag("event", name, { ...params, send_to: window.__lvGa4 });
  else if (window.__lvGtm && window.dataLayer) { window.dataLayer.push({ ecommerce: null }); window.dataLayer.push({ event: name, ecommerce: params }); }
}

/** GA4 e-ticaret olayı — yalnızca analitik rızası varsa. Etiketler henüz yüklenmediyse kuyruğa alınır ve yapılandırmadan sonra gönderilir. PII gönderilmez. */
export function trackEvent(name: GaEvent, params: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  if (window.__lvTagsReady) { send(name, params); return; }
  const q = (window.__lvQ ??= []);
  if (q.length < 30) q.push([name, params]);
}

if (typeof window !== "undefined") {
  window.__lvFlush = () => { const q = window.__lvQ ?? []; window.__lvQ = []; for (const [n, p] of q) send(n as GaEvent, p); };
}

function tagLoader(c: Consent, ga4Id: string, adsId: string, gtmId: string) {
  const ga = c.analytics && /^G-[A-Z0-9]+$/i.test(ga4Id) ? ga4Id : "";
  const ads = c.marketing && /^AW-\d+$/i.test(adsId) ? adsId : "";
  const gtm = c.analytics && /^GTM-[A-Z0-9]+$/i.test(gtmId) ? gtmId : "";
  const v = (b: boolean) => (b ? "'granted'" : "'denied'");
  return [
    "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}window.gtag=gtag;",
    `gtag('consent','default',{analytics_storage:${v(c.analytics)},ad_storage:${v(c.marketing)},ad_user_data:${v(c.marketing)},ad_personalization:${v(c.marketing)}});`,
    c.marketing ? "" : "gtag('set','ads_data_redaction',true);",
    "gtag('js',new Date());",
    ga ? `gtag('config',${JSON.stringify(ga)},{anonymize_ip:true});window.__lvGa4=${JSON.stringify(ga)};` : "",
    ads ? `gtag('config',${JSON.stringify(ads)});window.__lvAds=${JSON.stringify(ads)};` : "",
    ga || ads ? `(function(){var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(${JSON.stringify(ga || ads)});document.head.appendChild(s)})();` : "",
    gtm ? `window.__lvGtm=true;(function(w,d,s,l,i){w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i;f.parentNode.insertBefore(j,f)})(window,document,'script','dataLayer',${JSON.stringify(gtm)});` : "",
    "window.__lvTagsReady=true;if(window.__lvFlush)window.__lvFlush();window.dispatchEvent(new Event('lv:tags-ready'));",
  ].join("");
}

/** Google Ads satın alma dönüşümü (tarayıcı) — yalnızca pazarlama rızası ve dönüşüm kimliği/etiketi varsa. */
export function trackAdsConversion(sendTo: string, params: { value: number; currency: string; transaction_id: string }) {
  if (typeof window === "undefined" || !sendTo) return;
  const fire = () => { if (window.__lvAds && window.gtag) window.gtag("event", "conversion", { send_to: sendTo, ...params }); };
  if (window.__lvTagsReady) fire(); else window.addEventListener("lv:tags-ready", fire, { once: true });
}
