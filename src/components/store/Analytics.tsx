"use client";
import { useEffect } from "react";
import { trackAdsConversion, trackEvent } from "./Consent";

/** Sayfa düzeyinde tek seferlik GA4 olayı (rıza yoksa hiçbir şey gönderilmez). */
export function TrackOnce({ name, params }: { name: "view_item" | "begin_checkout" | "purchase"; params: Record<string, unknown> }) {
  useEffect(() => {
    const t = setTimeout(() => trackEvent(name, params), 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

/** Google Ads satın alma dönüşümü (tarayıcı tarafı; sipariş numarası ile tekilleştirilir). */
export function AdsConversionOnce({ sendTo, value, transactionId }: { sendTo: string; value: number; transactionId: string }) {
  useEffect(() => {
    const t = setTimeout(() => trackAdsConversion(sendTo, { value, currency: "TRY", transaction_id: transactionId }), 900);
    return () => clearTimeout(t);
  }, [sendTo, value, transactionId]);
  return null;
}
