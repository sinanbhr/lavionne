import { db } from "../db";

/**
 * Reklam kaynaklı sipariş/ciro ve kârlılık raporu. Yalnızca ödemesi onaylanmış, demo olmayan siparişler.
 * Ciro: iadeler düşülmüş tutar (KDV dahil). Net gelir: KDV hariç ürün satırları (iade edilen adetler düşülür).
 * Maliyet: sipariş anındaki ürün maliyeti; yoksa ürünün güncel maliyeti. Kâr = net gelir − maliyet − reklam harcaması.
 * Kargo, ödeme komisyonu ve paketleme giderleri dahil değildir.
 */
export type ReportRow = { key: string; orders: number; revenue: number; netRevenue: number; cost: number; adSpend: number };

type OrderAgg = { id: string; channel: string | null; source: string | null; medium: string | null; campaign: string | null; total: number; refunded: number; net_ex_tax: number; cost: number; missing_cost: number };

/** Tarih sütunu (@db.Date) için Türkiye saatine göre gün: [from günü, to'dan önceki son gün] aralığı, UTC gece yarısı olarak. */
export function spendDayRange(from: Date, to: Date) {
  const day = (d: Date) => new Date(new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 10) + "T00:00:00Z");
  return { gte: day(from), lt: new Date(day(new Date(to.getTime() - 1)).getTime() + 864e5) };
}

export async function marketingReport(from: Date, to: Date, includeTest: boolean) {
  const [orders, spend] = await Promise.all([
    db.$queryRaw<OrderAgg[]>`
      SELECT o."id", o."trafficChannel" AS channel, o."trafficSource" AS source, o."trafficMedium" AS medium, o."trafficCampaign" AS campaign,
        o."totalKurus"::int AS total,
        COALESCE((SELECT SUM(r."amountKurus") FROM "Refund" r WHERE r."orderId" = o."id" AND r."status" <> 'REJECTED'), 0)::int AS refunded,
        COALESCE(SUM(CASE WHEN oi."quantity" > 0 THEN (oi."lineTotalKurus" - oi."taxKurus") * (oi."quantity" - oi."refundedQty") / oi."quantity" ELSE 0 END), 0)::int AS net_ex_tax,
        COALESCE(SUM(COALESCE(oi."unitCostKurus", v."costKurus", 0) * (oi."quantity" - oi."refundedQty")), 0)::int AS cost,
        COUNT(*) FILTER (WHERE oi."unitCostKurus" IS NULL AND v."costKurus" IS NULL)::int AS missing_cost
      FROM "Order" o
      JOIN "OrderItem" oi ON oi."orderId" = o."id"
      LEFT JOIN "ProductVariant" v ON v."id" = oi."variantId"
      WHERE o."paidAt" >= ${from} AND o."paidAt" < ${to} AND o."isDemo" = false AND (${includeTest} OR o."isTest" = false)
        AND o."status" IN ('PAID','PREPARING','SHIPPED','DELIVERED','PARTIALLY_REFUNDED','REFUNDED')
      GROUP BY o."id"`,
    db.adSpend.groupBy({ by: ["channel"], where: { day: spendDayRange(from, to) }, _sum: { amountKurus: true } }),
  ]);

  const byChannel = new Map<string, ReportRow>();
  const byCampaign = new Map<string, ReportRow>();
  const row = (m: Map<string, ReportRow>, key: string) => {
    let r = m.get(key);
    if (!r) { r = { key, orders: 0, revenue: 0, netRevenue: 0, cost: 0, adSpend: 0 }; m.set(key, r); }
    return r;
  };
  let missingCostLines = 0;
  for (const o of orders) {
    const revenue = Math.max(0, o.total - o.refunded);
    const ch = o.channel ?? "Doğrudan";
    const camp = o.source ? `${o.source} / ${o.medium ?? "—"}${o.campaign ? ` / ${o.campaign}` : ""}` : "(doğrudan)";
    for (const r of [row(byChannel, ch), row(byCampaign, camp)]) {
      r.orders += 1; r.revenue += revenue; r.netRevenue += o.net_ex_tax; r.cost += o.cost;
    }
    missingCostLines += o.missing_cost;
  }
  for (const s of spend) row(byChannel, s.channel).adSpend += s._sum.amountKurus ?? 0;

  const channels = [...byChannel.values()].sort((a, b) => b.revenue - a.revenue || b.adSpend - a.adSpend);
  const campaigns = [...byCampaign.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 50);
  const totals = channels.reduce((t, r) => ({ ...t, orders: t.orders + r.orders, revenue: t.revenue + r.revenue, netRevenue: t.netRevenue + r.netRevenue, cost: t.cost + r.cost, adSpend: t.adSpend + r.adSpend }), { key: "Toplam", orders: 0, revenue: 0, netRevenue: 0, cost: 0, adSpend: 0 } as ReportRow);
  return { channels, campaigns, totals, missingCostLines };
}

export const profitOf = (r: ReportRow) => r.netRevenue - r.cost - r.adSpend;
/** ROAS: reklam harcamasının kaç katı ciro (KDV dahil, iade düşülmüş). Harcama yoksa null. */
export const roasOf = (r: ReportRow) => (r.adSpend > 0 ? r.revenue / r.adSpend : null);
