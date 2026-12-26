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

declare global { interface Window { dataLayer?: unknown[]; gtag?: (...a: unknown[]) => void; __lvGtm?: boolean; __lvGtag?: boolean } }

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

      {/* Analitik/pazarlama etiketleri yalnızca açık rıza ile yüklenir. GA4 analitik rızasıyla, Google Ads pazarlama rızasıyla. */}
      {consent && (consent.analytics || consent.marketing) && (ga4Id || adsId || gtmId) ? (
        <Script id="lv-consent-default" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}window.gtag=window.gtag||gtag;gtag('consent','default',{analytics_storage:'${consent.analytics ? "granted" : "denied"}',ad_storage:'${consent.marketing ? "granted" : "denied"}',ad_user_data:'${consent.marketing ? "granted" : "denied"}',ad_personalization:'${consent.marketing ? "granted" : "denied"}'});gtag('js',new Date());window.__lvGtag=${(consent.analytics && ga4Id) || (consent.marketing && adsId) ? "true" : "false"};${consent.analytics && ga4Id ? `gtag('config',${JSON.stringify(ga4Id)},{anonymize_ip:true});` : ""}${consent.marketing && adsId ? `gtag('config',${JSON.stringify(adsId)});` : ""}`}</Script>
      ) : null}
      {(consent?.analytics && ga4Id) || (consent?.marketing && adsId) ? (
        <Script src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(consent?.analytics && ga4Id ? ga4Id : adsId)}`} strategy="afterInteractive" />
      ) : null}
      {consent?.analytics && gtmId ? (
        <Script id="gtm" strategy="afterInteractive">{`window.__lvGtm=true;(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s);j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i;f.parentNode.insertBefore(j,f)})(window,document,'script','dataLayer',${JSON.stringify(gtmId)});`}</Script>
      ) : null}
    </>
  );
}

/** GA4 e-ticaret olayı — yalnızca gtag yüklüyse (rıza verilmişse) gönderilir. PII gönderilmez. */
export function trackEvent(name: "view_item" | "add_to_cart" | "begin_checkout" | "purchase" | "refund", params: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  // Her olay TEK kez gönderilir: sitenin kendi GA4/Ads etiketi (gtag.js) yüklüyse gtag ile (GTM de bu olayı görür);
  // yalnızca GTM varsa standart GA4 e-ticaret dataLayer biçimiyle. İkisi birden gönderilirse olay iki kez sayılır.
  if (window.__lvGtag && window.gtag) window.gtag("event", name, params);
  else if (window.__lvGtm && window.dataLayer) { window.dataLayer.push({ ecommerce: null }); window.dataLayer.push({ event: name, ecommerce: params }); }
}

/** Google Ads satın alma dönüşümü (tarayıcı) — yalnızca pazarlama rızası ve dönüşüm kimliği/etiketi varsa. */
export function trackAdsConversion(sendTo: string, params: { value: number; currency: string; transaction_id: string }) {
  if (typeof window !== "undefined" && window.gtag && sendTo) window.gtag("event", "conversion", { send_to: sendTo, ...params });
}
