"use client";
import { useEffect } from "react";
import { ATTR_COOKIE, attributionFromLanding, type Attribution } from "@/lib/attribution";

const PENDING = "lv_kaynak_bekleyen";
const MAX_AGE = 30 * 86400;

function consent(): { analytics: boolean; marketing: boolean } {
  const raw = document.cookie.split("; ").find((c) => c.startsWith("lv_consent="))?.slice(11);
  try { const c = raw ? JSON.parse(decodeURIComponent(raw)) : null; return { analytics: !!c?.analytics, marketing: !!c?.marketing }; } catch { return { analytics: false, marketing: false }; }
}

/** Rıza verildiyse bekleyen kaynağı 30 günlük çereze yazar; tıklama kimlikleri yalnızca pazarlama rızasıyla. */
function persist() {
  const pending = sessionStorage.getItem(PENDING);
  if (!pending) return;
  const c = consent();
  if (!c.analytics && !c.marketing) return;
  const a = JSON.parse(pending) as Attribution;
  if (!c.marketing) { delete a.gclid; delete a.gbraid; delete a.wbraid; delete a.fbclid; }
  document.cookie = `${ATTR_COOKIE}=${encodeURIComponent(JSON.stringify(a))}; path=/; max-age=${MAX_AGE}; samesite=lax${location.protocol === "https:" ? "; secure" : ""}`;
  sessionStorage.removeItem(PENDING);
}

/** Açılış sayfasında UTM/gclid/yönlendiren siteyi yakalar (son reklam/yönlendirme tıklaması kazanır, doğrudan giriş üzerine yazmaz). */
export function AttributionCapture() {
  useEffect(() => {
    try {
      const a = attributionFromLanding(new URL(location.href), document.referrer, location.hostname);
      if (a) sessionStorage.setItem(PENDING, JSON.stringify(a));
      persist();
    } catch { /* depolama kapalı olabilir */ }
    const onConsent = () => { try { persist(); } catch { /* yok say */ } };
    window.addEventListener("lv:consent", onConsent);
    return () => window.removeEventListener("lv:consent", onConsent);
  }, []);
  return null;
}
