import type { OrderStatus, Prisma } from "@prisma/client";
import { ORDER_LABELS } from "../commerce/state";

export function orderWhere(sp: Record<string, string | undefined>): Prisma.OrderWhereInput {
  const q = sp.q?.trim();
  return {
    ...(sp.durum && sp.durum in ORDER_LABELS ? { status: sp.durum as OrderStatus } : {}),
    ...(sp.test === "0" ? { isTest: false } : sp.test === "1" ? { isTest: true } : {}),
    ...(q ? { OR: [{ number: { contains: q, mode: "insensitive" } }, { customer: { email: { contains: q, mode: "insensitive" } } }, { customer: { name: { contains: q, mode: "insensitive" } } }] } : {}),
  };
}
