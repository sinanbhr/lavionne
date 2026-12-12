import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { clientIp, getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";
import { startPayment } from "@/lib/services/payments";

export const POST = route(async (req) => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Oturum gerekli");
  const { number } = await parseJson(req, z.object({ number: z.string().max(20) }));
  const o = await db.order.findFirst({ where: { number, customerId: c.id }, include: { reservations: { where: { status: "ACTIVE" } } } });
  if (!o) throw new HttpError(404, "Sipariş bulunamadı");
  if (!o.reservations.length) throw new HttpError(409, "Ödeme süresi doldu; lütfen ürünleri yeniden sepete ekleyin");
  const pay = await startPayment(o.id, (await clientIp()) ?? "127.0.0.1");
  if (!pay.ok) throw new HttpError(502, pay.error);
  return ok({ redirect: pay.redirectUrl ?? `/odeme/sonuc?siparis=${o.number}` });
});
