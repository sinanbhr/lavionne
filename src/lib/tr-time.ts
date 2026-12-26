/** Panelde datetime-local alanları İstanbul saatiyle (UTC+3, yaz saati yok) girilir; sunucu saat diliminden bağımsız çevrilir. */
export function fromTrInput(v: string | null): string | null {
  if (!v) return null;
  const d = new Date(/[zZ]|[+-]\d\d:\d\d$/.test(v) ? v : `${v.length === 16 ? `${v}:00` : v}+03:00`);
  return Number.isNaN(d.getTime()) ? "invalid" : d.toISOString();
}
export const toTrInput = (s: string | null) => (s ? new Date(new Date(s).getTime() + 3 * 3600e3).toISOString().slice(0, 16) : "");
