import { db } from "@/lib/db";
import { route, ok } from "@/lib/http";
import { getCustomer } from "@/lib/session";

export const GET = route(async () => {
  const c = await getCustomer();
  if (!c) return ok({ customer: null });
  const acc = await db.loyaltyAccount.findUnique({ where: { customerId: c.id } });
  return ok({ customer: { name: c.name, email: c.email, verified: !!c.emailVerifiedAt, status: c.status, loyalty: acc?.balance ?? 0 } });
});
