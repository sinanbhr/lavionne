"use client";
import { useEffect, useRef } from "react";

/** Alan ekranda yarısı görününce oturum başına bir kez görüntülenme sayar. */
export function PromoView({ id, children, className }: { id: string; children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const k = `lv_promo_${id}`;
    try { if (sessionStorage.getItem(k)) return; } catch { /* özel mod */ }
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        io.disconnect();
        try { sessionStorage.setItem(k, "1"); } catch { /* yok */ }
        navigator.sendBeacon?.(`/api/kampanya/${id}/goruntu`);
      }
    }, { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [id]);
  return <div ref={ref} className={className}>{children}</div>;
}
