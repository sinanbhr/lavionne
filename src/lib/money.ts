/** Para: tüm tutarlar kuruş (tamsayı). */
const fmt = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });

/** V9 biçimi: "1.190 ₺" */
export function formatTRY(kurus: number): string {
  return `${fmt.format(kurus / 100)} ₺`;
}

/** Ondalık TL metnini ("1.190,50" veya "1190.5") kuruşa çevirir. */
export function parseTRY(input: string): number {
  const s = input.trim().replace(/\s|₺/g, "");
  if (!s) throw new Error("Tutar boş");
  let normalized = s;
  if (s.includes(",")) normalized = s.replace(/\./g, "").replace(",", ".");
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0) throw new Error("Geçersiz tutar");
  return Math.round(n * 100);
}

/** KDV dahil fiyattan KDV payı (baz puan): tax = gross * r / (1 + r) */
export function taxFromGross(grossKurus: number, rateBps: number): number {
  return Math.round((grossKurus * rateBps) / (10000 + rateBps));
}

export function toDecimalString(kurus: number): string {
  return (kurus / 100).toFixed(2);
}
