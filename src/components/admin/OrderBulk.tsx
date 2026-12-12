"use client";

/** Seçili siparişler için yazdırma ve tümünü seç düğmeleri (form="toplu" içindeki ids kutuları). */
export function SelectAll() {
  return <input type="checkbox" aria-label="Tümünü seç" onChange={(e) => document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="toplu"]').forEach((c) => { c.checked = e.currentTarget.checked; })} />;
}

export function PrintSelected() {
  return (
    <button type="button" className="mini" onClick={(e) => {
      const b = e.currentTarget;
      const ids = [...document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="toplu"]:checked')].map((c) => c.value);
      if (!ids.length) { const t = b.textContent; b.textContent = "Önce sipariş seçin"; setTimeout(() => { b.textContent = t; }, 1800); return; }
      window.open(`/admin/yazdir/siparis?${new URLSearchParams(ids.map((i) => ["id", i]))}`, "_blank", "noopener");
    }}>Seçilenleri yazdır (paketleme fişi)</button>
  );
}

export function PrintNow() {
  return <button type="button" className="mini primary lv-noprint" onClick={() => window.print()}>Yazdır</button>;
}
