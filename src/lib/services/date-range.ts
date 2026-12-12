/** Yönetim raporları için tarih aralığı (Europe/Istanbul gün sınırları; bitiş hariç). */
export type RangeKey = "7" | "30" | "90" | "365" | "bugun" | "dun" | "bu-ay" | "gecen-ay" | "bu-yil" | "ozel";
export type DateRange = { from: Date; to: Date; key: RangeKey; label: string; bas: string; bit: string };

export const PRESETS: [RangeKey, string][] = [["bugun", "Bugün"], ["dun", "Dün"], ["7", "Son 7 gün"], ["30", "Son 30 gün"], ["bu-ay", "Bu ay"], ["gecen-ay", "Geçen ay"], ["90", "Son 90 gün"], ["bu-yil", "Bu yıl"], ["365", "Son 365 gün"]];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** İstanbul'daki takvim günü (YYYY-MM-DD). */
export function istDay(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
const start = (ymd: string) => new Date(`${ymd}T00:00:00+03:00`);
const addDays = (ymd: string, n: number) => istDay(new Date(start(ymd).getTime() + n * 864e5 + 3_600_000));
const fmt = (ymd: string) => ymd.split("-").reverse().join(".");

export function resolveRange(sp: { donem?: string; bas?: string; bit?: string }, now = new Date()): DateRange {
  const today = istDay(now);
  const mk = (key: RangeKey, bas: string, bit: string, label?: string): DateRange =>
    ({ key, bas, bit, from: start(bas), to: start(addDays(bit, 1)), label: label ?? (bas === bit ? fmt(bas) : `${fmt(bas)} – ${fmt(bit)}`) });
  if (DAY.test(sp.bas ?? "") && DAY.test(sp.bit ?? "")) {
    let [b, e] = [sp.bas!, sp.bit!];
    if (b > e) [b, e] = [e, b];
    if (e > today) e = today;
    if (b > e) b = e;
    if (start(e).getTime() - start(b).getTime() > 3 * 366 * 864e5) b = addDays(e, -3 * 366);
    return mk("ozel", b, e);
  }
  const [y, m] = today.split("-");
  switch (sp.donem) {
    case "bugun": return mk("bugun", today, today, `Bugün · ${fmt(today)}`);
    case "dun": { const d = addDays(today, -1); return mk("dun", d, d, `Dün · ${fmt(d)}`); }
    case "bu-ay": return mk("bu-ay", `${y}-${m}-01`, today);
    case "gecen-ay": { const last = addDays(`${y}-${m}-01`, -1); return mk("gecen-ay", `${last.slice(0, 8)}01`, last); }
    case "bu-yil": return mk("bu-yil", `${y}-01-01`, today);
    case "7": case "90": case "365": return mk(sp.donem as RangeKey, addDays(today, -(Number(sp.donem) - 1)), today);
    default: return mk("30", addDays(today, -29), today);
  }
}
