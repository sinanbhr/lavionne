"use client";

/** Telefonda hızlı stok: aynı formdaki "delta" alanını birer birer artırır/azaltır. */
export function StockStep({ by }: { by: 1 | -1 }) {
  return (
    <button type="button" className="mini lv-step" aria-label={by > 0 ? "Bir artır" : "Bir azalt"} onClick={(e) => {
      const input = e.currentTarget.form?.elements.namedItem("delta");
      if (!(input instanceof HTMLInputElement)) return;
      const next = (Number(input.value) || 0) + by;
      input.value = next ? String(next) : "";
    }}>{by > 0 ? "+" : "−"}</button>
  );
}
