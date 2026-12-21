"use client";
import { useEffect } from "react";

/** Mağaza görsellerinde sağ tık "Resmi kaydet" ve sürükleyerek kopyalamayı kapatır (ekran görüntüsünü engellemez). */
export function ImageGuard() {
  useEffect(() => {
    const isImg = (t: EventTarget | null) => t instanceof Element && (t.tagName === "IMG" || !!t.closest(".lv-wm"));
    const block = (e: Event) => { if (isImg(e.target)) e.preventDefault(); };
    document.addEventListener("contextmenu", block);
    document.addEventListener("dragstart", block);
    return () => { document.removeEventListener("contextmenu", block); document.removeEventListener("dragstart", block); };
  }, []);
  return null;
}
