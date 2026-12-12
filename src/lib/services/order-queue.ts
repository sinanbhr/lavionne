import type { OrderStatus, Prisma } from "@prisma/client";
import { db } from "../db";

/**
 * Sipariş operasyon kuyruğu: durum sekmeleri, bekleme süreleri, canlı yeni sipariş akışı.
 * "Yeni" = ödemesi PayTR (veya test sağlayıcı) bildirimiyle doğrulanmış, henüz hazırlanmaya alınmamış sipariş.
 */
export const ORDER_TABS = [
  { key: "bekleyen", label: "İşlem bekleyen", statuses: ["PAID", "PREPARING"] },
  { key: "yeni", label: "Yeni", statuses: ["PAID"] },
  { key: "hazirlaniyor", label: "Hazırlanıyor", statuses: ["PREPARING"] },
  { key: "kargoda", label: "Kargoda", statuses: ["SHIPPED"] },
  { key: "teslim", label: "Teslim edildi", statuses: ["DELIVERED"] },
  { key: "odeme", label: "Ödeme bekleyen", statuses: ["PENDING_PAYMENT", "PAYMENT_FAILED"] },
  { key: "iade-iptal", label: "İptal / iade", statuses: ["CANCELLED", "REFUNDED", "PARTIALLY_REFUNDED"] },
  { key: "tumu", label: "Tümü", statuses: [] },
] as const satisfies readonly { key: string; label: string; statuses: readonly OrderStatus[] }[];

export type OrderTabKey = (typeof ORDER_TABS)[number]["key"];
export const tabOf = (k: string | undefined) => ORDER_TABS.find((t) => t.key === k) ?? ORDER_TABS[0];

/** Hazırlanması gereken siparişlerde bekleme eşiği (saat) — aşılırsa listede uyarı. */
export const SLA_HOURS = 24;

export function queueWhere(sp: Record<string, string | undefined>): Prisma.OrderWhereInput {
  const tab = tabOf(sp.sekme);
  const q = sp.q?.trim();
  return {
    ...(tab.statuses.length ? { status: { in: [...tab.statuses] } } : {}),
    ...(sp.test === "0" ? { isTest: false } : sp.test === "1" ? { isTest: true } : {}),
    ...(q ? { OR: [
      { number: { contains: q, mode: "insensitive" } },
      { customer: { email: { contains: q, mode: "insensitive" } } },
      { customer: { name: { contains: q, mode: "insensitive" } } },
      { customer: { phone: { contains: q.replace(/\s/g, "") } } },
      { shipments: { some: { trackingNo: { contains: q, mode: "insensitive" } } } },
    ] } : {}),
  };
}

/** İşlem bekleyen sekmelerde en eski sipariş üstte (ilk gelen ilk hazırlanır); diğerlerinde en yeni üstte. */
export function queueOrder(sp: Record<string, string | undefined>): Prisma.OrderOrderByWithRelationInput[] {
  const k = tabOf(sp.sekme).key;
  return ["bekleyen", "yeni", "hazirlaniyor"].includes(k) ? [{ paidAt: "asc" }, { placedAt: "asc" }] : [{ placedAt: "desc" }];
}

export async function tabCounts(test: string | undefined) {
  const base: Prisma.OrderWhereInput = test === "0" ? { isTest: false } : test === "1" ? { isTest: true } : {};
  const rows = await db.order.groupBy({ by: ["status"], where: base, _count: { _all: true } });
  const by = new Map(rows.map((r) => [r.status, r._count._all]));
  return Object.fromEntries(ORDER_TABS.map((t) => [t.key, t.statuses.length ? t.statuses.reduce((s, st) => s + (by.get(st) ?? 0), 0) : rows.reduce((s, r) => s + r._count._all, 0)])) as Record<OrderTabKey, number>;
}

/** Bekleme süresi metni ve eşik aşımı. */
export function waiting(since: Date | null, now: number): { text: string; late: boolean } {
  if (!since) return { text: "", late: false };
  const min = Math.max(0, Math.floor((now - since.getTime()) / 60000));
  const text = min < 60 ? `${min} dk` : min < 48 * 60 ? `${Math.floor(min / 60)} sa` : `${Math.floor(min / 1440)} gün`;
  return { text, late: min >= SLA_HOURS * 60 };
}

/** Canlı akış: verilen zamandan sonra ödemesi onaylanan siparişler + "Yeni" sayısı. */
export async function newOrdersSince(since: Date) {
  const [orders, newCount] = await Promise.all([
    db.order.findMany({
      where: { paidAt: { gt: since }, status: { in: ["PAID", "PREPARING", "SHIPPED", "DELIVERED"] } },
      orderBy: { paidAt: "asc" }, take: 20,
      select: { id: true, number: true, totalKurus: true, paidAt: true, isTest: true, customer: { select: { name: true } }, _count: { select: { items: true } } },
    }),
    db.order.count({ where: { status: "PAID" } }),
  ]);
  return {
    newCount,
    orders: orders.map((o) => ({ id: o.id, number: o.number, totalKurus: o.totalKurus, paidAt: o.paidAt!.toISOString(), isTest: o.isTest, customer: o.customer.name, items: o._count.items })),
  };
}
