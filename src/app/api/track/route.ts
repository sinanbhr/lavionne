import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { clientIp } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";
import { ORDER_LABELS, SHIPMENT_LABELS } from "@/lib/commerce/state";

export const POST = route(async (req) => {
  const b = await parseJson(req, z.object({ number: z.string().trim().toUpperCase().max(20), email: z.email().trim().toLowerCase() }));
  const rl = await rateLimit(`track:${await clientIp()}`, 20, 600);
  if (!rl.ok) throw new HttpError(429, "Çok fazla sorgu. Lütfen daha sonra tekrar deneyin.");
  const o = await db.order.findFirst({ where: { number: b.number, customer: { email: b.email } }, include: { shipments: true, events: { orderBy: { createdAt: "desc" }, take: 10 } } });
  if (!o) throw new HttpError(404, "Sipariş bulunamadı. Sipariş numarasını ve e-posta adresini kontrol edin.");
  return ok({
    number: o.number, status: ORDER_LABELS[o.status],
    shipments: o.shipments.filter((s) => !s.isReturn).map((s) => ({ carrier: s.carrier, trackingNo: s.trackingNo, status: SHIPMENT_LABELS[s.status], url: s.trackingUrl, manual: s.mode === "manual" })),
    events: o.events.filter((e) => e.kind !== "note").map((e) => ({ at: e.createdAt, message: e.message ?? (e.to ? ORDER_LABELS[e.to as keyof typeof ORDER_LABELS] ?? e.to : "") })),
  });
});
