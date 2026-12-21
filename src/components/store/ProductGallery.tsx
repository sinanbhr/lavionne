"use client";
import { useCallback, useEffect, useRef, useState } from "react";

type Img = { id: string; url: string; alt: string };

/** Ürün galerisi: küçük resme tıklayınca ana görsel değişir; ana görsele tıklayınca tam ekran büyütme (ok tuşları, kaydırma, Esc). */
export function ProductGallery({ images, name }: { images: Img[]; name: string }) {
  const [cur, setCur] = useState(0);
  const [open, setOpen] = useState(false);
  const touch = useRef<number | null>(null);
  const n = images.length;
  const go = useCallback((d: number) => setCur((c) => (c + d + n) % n), [n]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, go]);

  if (!n) return <div className="lv-pdp-gallery" />;
  const main = images[cur]!;
  const onTouchStart = (e: React.TouchEvent) => { touch.current = e.touches[0]?.clientX ?? null; };
  const onTouchEnd = (e: React.TouchEvent) => {
    const x0 = touch.current; touch.current = null;
    const x1 = e.changedTouches[0]?.clientX;
    if (x0 == null || x1 == null || Math.abs(x1 - x0) < 40 || n < 2) return;
    go(x1 < x0 ? 1 : -1);
  };

  return (
    <div className="lv-pdp-gallery">
      <button type="button" className="lv-gal-main lv-wm" onClick={() => setOpen(true)} aria-label={`${name} görselini büyüt`} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
        <img src={main.url} alt={main.alt} width={1024} height={1024} fetchPriority={cur === 0 ? "high" : undefined} />
        <span className="lv-gal-zoom" aria-hidden="true">⤢</span>
        {n > 1 ? <span className="lv-gal-count" aria-hidden="true">{cur + 1} / {n}</span> : null}
      </button>
      {n > 1 ? (
        <div className="lv-pdp-thumbs" role="list">
          {images.map((im, i) => (
            <button type="button" role="listitem" key={im.id} className={`lv-gal-thumb${i === cur ? " on" : ""}`} onClick={() => setCur(i)} aria-label={`Görsel ${i + 1}`} aria-current={i === cur}>
              <img src={im.url} alt="" width={256} height={256} loading="lazy" />
            </button>
          ))}
        </div>
      ) : null}
      {open ? (
        <div className="lv-lightbox" role="dialog" aria-modal="true" aria-label={`${name} görselleri`} onClick={() => setOpen(false)} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <span className="lv-wm lv-lb-img" onClick={(e) => e.stopPropagation()}><img src={main.url} alt={main.alt} /></span>
          <button type="button" className="lv-lb-close" onClick={() => setOpen(false)} aria-label="Kapat">×</button>
          {n > 1 ? (
            <>
              <button type="button" className="lv-lb-nav prev" onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label="Önceki görsel">‹</button>
              <button type="button" className="lv-lb-nav next" onClick={(e) => { e.stopPropagation(); go(1); }} aria-label="Sonraki görsel">›</button>
              <span className="lv-lb-count">{cur + 1} / {n}</span>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
