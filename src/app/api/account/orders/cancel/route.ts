import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";
import { cancelOrder } from "@/lib/services/orders";

export const POST = route(async (req) => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Oturum gerekli");
  const { number } = await parseJson(req, z.object({ number: z.string().max(20) }));
  const o = await db.order.findFirst({ where: { number, customerId: c.id } });
  if (!o) throw new HttpError(404, "Sipariş bulunamadı");
  if (!["PENDING_PAYMENT", "PAYMENT_FAILED", "PAID"].includes(o.status)) throw new HttpError(400, "Hazırlanmaya başlanan siparişler için iade talebi oluşturun");
  await cancelOrder(o.id, null, "Müşteri iptali");
  return ok({ message: "Siparişiniz iptal edildi" });
});
