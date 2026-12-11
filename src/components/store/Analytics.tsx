"use client";
import { useEffect } from "react";
import { trackEvent } from "./Consent";

/** Sayfa düzeyinde tek seferlik GA4 olayı (rıza yoksa hiçbir şey gönderilmez). */
export function TrackOnce({ name, params }: { name: "view_item" | "begin_checkout" | "purchase"; params: Record<string, unknown> }) {
  useEffect(() => {
    const t = setTimeout(() => trackEvent(name, params), 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
