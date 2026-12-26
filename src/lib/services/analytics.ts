import { db } from "../db";

/** Dashboard metrikleri — yalnızca gerçek DB verisi. Test (sandbox) siparişleri ayrı raporlanır. */
export async function dashboard(since: Date, until: Date, includeTest: boolean) {
  const base = { placedAt: { gte: since, lt: until }, ...(includeTest ? {} : { isTest: false }), isDemo: false };
  const paidStatuses = ["PAID", "PREPARING", "SHIPPED", "DELIVERED", "PARTIALLY_REFUNDED", "REFUNDED"] as const;
  const [paid, cancelled, refunds, pendingShip, lowStock, costRows, dailyRows] = await Promise.all([
    // Brüt: dönemde ödemesi alınmış TÜM siparişler (sonradan iptal/iade edilenler dahil); iadeler ayrıca düşülür → net doğru çıkar
    db.order.aggregate({ where: { ...base, OR: [{ status: { in: [...paidStatuses] } }, { status: "CANCELLED", paidAt: { not: null } }] }, _sum: { totalKurus: true, shippingKurus: true, taxKurus: true, discountKurus: true }, _count: { _all: true } }),
    db.order.count({ where: { ...base, status: "CANCELLED", paidAt: { not: null } } }),
    db.refund.aggregate({ where: { createdAt: { gte: since, lt: until }, status: { not: "REJECTED" }, order: includeTest ? {} : { isTest: false } }, _sum: { amountKurus: true }, _count: { _all: true } }),
    db.order.count({ where: { status: { in: ["PAID", "PREPARING"] }, ...(includeTest ? {} : { isTest: false }) } }),
    db.$queryRaw<{ id: string; name: string; sku: string; available: number }[]>`
      SELECT v."id", p."name", v."sku", (v."stock" - v."reserved")::int AS available
      FROM "ProductVariant" v JOIN "Product" p ON p."id" = v."productId"
      WHERE v."active" AND p."archivedAt" IS NULL AND (v."stock" - v."reserved") <= v."lowStockAt"
      ORDER BY available ASC LIMIT 10`,
    db.$queryRaw<{ revenue: bigint | null; cost: bigint | null }[]>`
      SELECT SUM(oi."lineTotalKurus" - oi."taxKurus")::bigint AS revenue,
             SUM(COALESCE(oi."unitCostKurus", v."costKurus", 0) * (oi."quantity" - oi."refundedQty"))::bigint AS cost
      FROM "OrderItem" oi JOIN "Order" o ON o."id" = oi."orderId" LEFT JOIN "ProductVariant" v ON v."id" = oi."variantId"
      WHERE o."placedAt" >= ${since} AND o."placedAt" < ${until} AND o."isDemo" = false AND (${includeTest} OR o."isTest" = false)
        AND o."status" IN ('PAID','PREPARING','SHIPPED','DELIVERED','PARTIALLY_REFUNDED')`,
    db.$queryRaw<{ day: Date; total: bigint }[]>`
      SELECT date_trunc('day', o."paidAt" AT TIME ZONE 'Europe/Istanbul') AS day, SUM(o."totalKurus")::bigint AS total
      FROM "Order" o WHERE o."paidAt" >= ${since} AND o."paidAt" < ${until} AND o."isDemo" = false AND (${includeTest} OR o."isTest" = false)
      GROUP BY 1 ORDER BY 1`,
  ]);
  const gross = paid._sum.totalKurus ?? 0;
  const refunded = refunds._sum.amountKurus ?? 0;
  const net = gross - refunded;
  const count = paid._count._all;
  const revenueExTax = Number(costRows[0]?.revenue ?? 0);
  const cost = Number(costRows[0]?.cost ?? 0);
  return {
    gross, refunded, net, count, cancelled, refundCount: refunds._count._all,
    avgBasket: count ? Math.round(gross / count) : 0,
    pendingShip, lowStock,
    grossProfit: revenueExTax - cost, hasCostData: cost > 0,
    daily: dailyRows.map((d) => ({ day: d.day, total: Number(d.total) })),
  };
}
