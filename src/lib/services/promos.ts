import { db } from "../db";
import { getSetting } from "../settings";
import { PROMO_KEYS, daysLeft, promoLive, type Promo, type PromoKey } from "../promos";

export type LivePromo = Promo & { key: PromoKey; days: number | null };
const now = () => new Date();

/** Bu sayfada yayında olan kampanya alanları. */
export async function livePromos(page: { kind: "urunler" } | { kind: "kategori"; slug: string }) {
  const all = await getSetting("shopPromos");
  const t = now();
  const out: Partial<Record<PromoKey, LivePromo>> = {};
  for (const k of PROMO_KEYS) { const p = all[k]; if (p && promoLive(p, page, t)) out[k] = { ...p, key: k, days: p.countdown ? daysLeft(p, t) : null }; }
  return out;
}

/** Günlük sayaç (görüntülenme / tıklanma). Hata sayfayı bozmaz. */
export async function countPromo(key: PromoKey, kind: "views" | "clicks") {
  const d = new Date(); const day = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  try {
    await db.promoStat.upsert({ where: { key_day: { key, day } }, create: { key, day, [kind]: 1 }, update: { [kind]: { increment: 1 } } });
  } catch (e) { console.error("promo sayaç", e); }
}

export async function promoStats(days = 30) {
  const since = new Date(Date.now() - days * 864e5);
  const rows = await db.promoStat.groupBy({ by: ["key"], where: { day: { gte: since } }, _sum: { views: true, clicks: true } });
  return Object.fromEntries(rows.map((r) => [r.key, { views: r._sum.views ?? 0, clicks: r._sum.clicks ?? 0 }])) as Partial<Record<PromoKey, { views: number; clicks: number }>>;
}
