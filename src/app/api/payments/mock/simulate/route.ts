import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { appEnv } from "@/lib/env";
import { getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";
import { hmacSha256, randomToken } from "@/lib/crypto";
import { processWebhook } from "@/lib/services/webhooks";

/** Test sağlayıcısı: imzalı webhook üretir ve gerçek webhook kod yolundan işler. Production'da kapalı. */
export const POST = route(async (req) => {
  if (appEnv() === "production") throw new HttpError(404, "Bulunamadı");
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Oturum gerekli");
  const b = await parseJson(req, z.object({ token: z.string(), result: z.enum(["success", "fail"]) }));
  const p = await db.payment.findFirst({ where: { providerToken: b.token, provider: "mock", order: { customerId: c.id } }, include: { order: true } });
  if (!p) throw new HttpError(404, "Ödeme bulunamadı");
  const body = JSON.stringify({ eventId: `evt_${randomToken(8)}`, token: b.token, conversationId: p.conversationId, status: b.result === "success" ? "SUCCESS" : "FAILURE" });
  const headers = new Headers({ "x-mock-signature": hmacSha256(process.env.MOCK_WEBHOOK_SECRET ?? "mock-dev-secret", body) });
  await processWebhook("mock", headers, body);
  return ok({ message: b.result === "success" ? "Test ödemesi onaylandı" : "Test ödemesi reddedildi", redirect: `/odeme/sonuc?siparis=${p.order.number}` });
});
