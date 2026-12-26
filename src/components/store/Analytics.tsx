"use client";
import { useEffect, useRef } from "react";
import { trackAdsConversion, trackEvent, type GaEvent } from "./Consent";

/** Sayfa düzeyinde tek seferlik GA4 olayı (rıza yoksa hiçbir şey gönderilmez; etiketler hazır değilse kuyruğa alınır). */
export function TrackOnce({ name, params }: { name: GaEvent; params: Record<string, unknown> }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    trackEvent(name, params);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/**
 * Google Ads satın alma dönüşümü (tarayıcı tarafı). Sunucu yalnızca PayTR'nin imzalı bildirimiyle ÖDENMİŞ,
 * test olmayan ve daha önce dönüşümü basılmamış siparişte bu bileşeni çizer; ayrıca transaction_id ile Ads tarafında tekilleşir.
 */
export function AdsConversionOnce({ sendTo, value, transactionId }: { sendTo: string; value: number; transactionId: string }) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    trackAdsConversion(sendTo, { value, currency: "TRY", transaction_id: transactionId });
  }, [sendTo, value, transactionId]);
  return null;
}
