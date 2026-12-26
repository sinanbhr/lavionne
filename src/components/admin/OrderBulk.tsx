"use client";

/** Seçili siparişler için yazdırma ve tümünü seç düğmeleri (form="toplu" içindeki ids kutuları). */
export function SelectAll({ form = "toplu" }: { form?: string }) {
  return <input type="checkbox" aria-label="Tümünü seç" onChange={(e) => { const on = e.currentTarget.checked; document.querySelectorAll<HTMLInputElement>(`input[name="ids"][form="${form}"]`).forEach((c) => { c.checked = on; }); }} />;
}

export function PrintSelected({ label = "Seçilenleri yazdır (paketleme fişi)" }: { label?: string }) {
  return (
    <button type="button" className="mini" onClick={(e) => {
      const b = e.currentTarget;
      const ids = [...document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="toplu"]:checked')].map((c) => c.value);
      if (!ids.length) { const t = b.textContent; b.textContent = "Önce sipariş seçin"; setTimeout(() => { b.textContent = t; }, 1800); return; }
      window.open(`/admin/yazdir/siparis?${new URLSearchParams(ids.map((i) => ["id", i]))}`, "_blank", "noopener");
    }}>{label}</button>
  );
}

export function PrintLabels({ label = "Seçilenlerin kargo etiketi" }: { label?: string }) {
  return (
    <button type="button" className="mini" onClick={(e) => {
      const b = e.currentTarget;
      const ids = [...document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="toplu"]:checked')].map((c) => c.value);
      if (!ids.length) { const t = b.textContent; b.textContent = "Önce sipariş seçin"; setTimeout(() => { b.textContent = t; }, 1800); return; }
      window.open(`/admin/yazdir/etiket?${new URLSearchParams(ids.map((i) => ["id", i]))}`, "_blank", "noopener");
    }}>{label}</button>
  );
}

export function PrintNow() {
  return <button type="button" className="mini primary lv-noprint" onClick={() => window.print()}>Yazdır</button>;
}
