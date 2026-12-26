import { db } from "../db";
import { dashboard } from "./analytics";
import { marketingReport, roasOf } from "./marketing-report";
import { istDay } from "./date-range";

// Ödemesi alınmış siparişler; sonradan iptal edilen (iadesi yapılmış) siparişler de brüte girer, iade ayrıca düşülür.
// Tüm sorgular ayrıca paidAt aralığı / paidAt IS NOT NULL ile süzülür, ödenmeden iptal olanlar girmez.
const PAID_SQL = `('PAID','PREPARING','SHIPPED','DELIVERED','PARTIALLY_REFUNDED','REFUNDED','CANCELLED')`;

/** Yüzde değişim; önceki dönem 0 ise null (sonsuz artış anlamsız). */
export function pctChange(cur: number, prev: number): number | null {
  if (!prev) return null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}

/** Günlük seriyi boş günleri 0 ile doldurarak döndürür (İstanbul günleri). */
export function fillDays(from: Date, to: Date, rows: { day: string; total: number; orders: number }[]) {
  const map = new Map(rows.map((r) => [r.day, r]));
  const out: { day: string; total: number; orders: number }[] = [];
  for (let t = from.getTime(); t < to.getTime() && out.length < 1200; t += 864e5) {
    const d = istDay(new Date(t + 3_600_000));
    if (out.length && out[out.length - 1]!.day === d) continue;
    out.push(map.get(d) ?? { day: d, total: 0, orders: 0 });
  }
  return out;
}

async function daily(from: Date, to: Date, includeTest: boolean) {
  const rows = await db.$queryRawUnsafe<{ day: string; total: bigint; orders: bigint }[]>(
    `SELECT to_char(o."paidAt" AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD') AS day, SUM(o."totalKurus")::bigint AS total, COUNT(*)::bigint AS orders
     FROM "Order" o WHERE o."paidAt" >= $1 AND o."paidAt" < $2 AND o."isDemo" = false AND ($3 OR o."isTest" = false) AND o."status" IN ${PAID_SQL}
     GROUP BY 1 ORDER BY 1`, from, to, includeTest);
  return fillDays(from, to, rows.map((r) => ({ day: r.day, total: Number(r.total), orders: Number(r.orders) })));
}

async function customerMix(from: Date, to: Date, includeTest: boolean) {
  const [r] = await db.$queryRawUnsafe<{ buyers: bigint; fresh: bigint }[]>(
    `WITH firsts AS (
       SELECT o."customerId", MIN(o."paidAt") AS first_paid FROM "Order" o
       WHERE o."paidAt" IS NOT NULL AND o."isDemo" = false AND ($3 OR o."isTest" = false) AND o."status" IN ${PAID_SQL}
       GROUP BY o."customerId"),
     buyers AS (
       SELECT DISTINCT o."customerId" FROM "Order" o
       WHERE o."paidAt" >= $1 AND o."paidAt" < $2 AND o."isDemo" = false AND ($3 OR o."isTest" = false) AND o."status" IN ${PAID_SQL})
     SELECT COUNT(*)::bigint AS buyers, COUNT(*) FILTER (WHERE f.first_paid >= $1)::bigint AS fresh
     FROM buyers b JOIN firsts f ON f."customerId" = b."customerId"`, from, to, includeTest);
  const buyers = Number(r?.buyers ?? 0), fresh = Number(r?.fresh ?? 0);
  return { buyers, fresh, returning: buyers - fresh };
}

export async function executive(from: Date, to: Date, includeTest: boolean) {
  const span = to.getTime() - from.getTime();
  const pFrom = new Date(from.getTime() - span), pTo = from;
  const now = new Date();
  const [cur, prev, curDaily, prevDaily, mixCur, mixPrev, topProducts, topCategories, mkt, todo] = await Promise.all([
    dashboard(from, to, includeTest),
    dashboard(pFrom, pTo, includeTest),
    daily(from, to, includeTest),
    daily(pFrom, pTo, includeTest),
    customerMix(from, to, includeTest),
    customerMix(pFrom, pTo, includeTest),
    db.$queryRawUnsafe<{ productId: string; name: string; image: string | null; qty: bigint; revenue: bigint }[]>(
      `SELECT oi."productId", MAX(oi."productName") AS name, MAX(oi."imageUrl") AS image, SUM(oi."quantity" - oi."refundedQty")::bigint AS qty, SUM(oi."lineTotalKurus")::bigint AS revenue
       FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
       WHERE o."paidAt" >= $1 AND o."paidAt" < $2 AND o."isDemo" = false AND ($3 OR o."isTest" = false) AND o."status" IN ${PAID_SQL}
       GROUP BY oi."productId" ORDER BY revenue DESC LIMIT 5`, from, to, includeTest),
    db.$queryRawUnsafe<{ name: string; revenue: bigint; qty: bigint }[]>(
      `SELECT COALESCE(c."name", 'Kategorisiz') AS name, SUM(oi."lineTotalKurus")::bigint AS revenue, SUM(oi."quantity")::bigint AS qty
       FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId" LEFT JOIN "Product" p ON p.id = oi."productId" LEFT JOIN "Category" c ON c.id = p."categoryId"
       WHERE o."paidAt" >= $1 AND o."paidAt" < $2 AND o."isDemo" = false AND ($3 OR o."isTest" = false) AND o."status" IN ${PAID_SQL}
       GROUP BY 1 ORDER BY revenue DESC LIMIT 5`, from, to, includeTest),
    marketingReport(from, to, includeTest),
    Promise.all([
      db.order.count({ where: { status: "PAID", isDemo: false, ...(includeTest ? {} : { isTest: false }) } }),
      db.order.count({ where: { status: "PREPARING", isDemo: false, ...(includeTest ? {} : { isTest: false }) } }),
      db.order.count({ where: { status: { in: ["PAID", "PREPARING"] }, isDemo: false, paidAt: { lt: new Date(now.getTime() - 24 * 3600e3) }, ...(includeTest ? {} : { isTest: false }) } }),
      db.review.count({ where: { status: "PENDING" } }),
      db.outboundMessage.count({ where: { status: "FAILED", createdAt: { gte: new Date(now.getTime() - 7 * 864e5) } } }),
      db.invoice.count({ where: { status: "FAILED" } }),
      db.refund.count({ where: { status: { in: ["REQUESTED", "APPROVED", "PROVIDER_PENDING"] } } }),
      db.$queryRaw<{ out: bigint }[]>`SELECT COUNT(*)::bigint AS out FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId" WHERE v."active" AND p."archivedAt" IS NULL AND p."status" = 'PUBLISHED' AND (v."stock" - v."reserved") <= 0`,
    ]),
  ]);
  const [awaitingPrep, preparing, late, pendingReviews, failedMsgs, failedInvoices, openRefunds, outRows] = todo;
  const totalRev = topCategories.reduce((a, c) => a + Number(c.revenue), 0);
  return {
    cur, prev, curDaily, prevDaily, mixCur, mixPrev,
    refundRate: cur.gross ? (cur.refunded / cur.gross) * 100 : 0,
    prevRefundRate: prev.gross ? (prev.refunded / prev.gross) * 100 : 0,
    margin: cur.hasCostData && cur.net ? (cur.grossProfit / cur.net) * 100 : null,
    topProducts: topProducts.map((p) => ({ ...p, qty: Number(p.qty), revenue: Number(p.revenue) })),
    topCategories: topCategories.map((c) => ({ name: c.name, revenue: Number(c.revenue), qty: Number(c.qty), share: totalRev ? (Number(c.revenue) / totalRev) * 100 : 0 })),
    channels: mkt.channels.slice(0, 6).map((r) => ({ ...r, roas: roasOf(r) })),
    adSpend: mkt.totals.adSpend,
    todo: { awaitingPrep, preparing, late, pendingReviews, failedMsgs, failedInvoices, openRefunds, outOfStock: Number(outRows[0]?.out ?? 0), lowStock: cur.lowStock.length },
  };
}
export type Executive = Awaited<ReturnType<typeof executive>>;
