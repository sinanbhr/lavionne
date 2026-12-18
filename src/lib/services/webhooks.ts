import { Prisma } from "@prisma/client";
import { db } from "../db";
import { paymentProvider } from "../integrations/payment";
import { confirmPayment, failPayment } from "./orders";
import { loadSecrets } from "../secrets";

/**
 * İmzalı webhook işleme. Aynı olay (provider+eventKey) yalnızca bir kez işlenir.
 * Başarı → confirmPayment (idempotent), başarısızlık → failPayment.
 */
export async function processWebhook(providerName: string, headers: Headers, body: string) {
  await loadSecrets();
  const provider = paymentProvider(providerName);
  const v = provider.verifyWebhook(headers, body);
  let payload: Prisma.InputJsonValue;
  try { payload = JSON.parse(body); } catch { payload = { raw: body.slice(0, 5000) }; }
  if (!v.valid) {
    await db.webhookEvent.create({ data: { provider: providerName, eventKey: `invalid:${Date.now()}:${Math.random()}`, payload, verified: false, error: "İmza doğrulanamadı" } });
    return { status: 401 as const, message: "invalid signature" };
  }
  try {
    await db.webhookEvent.create({ data: { provider: providerName, eventKey: v.eventKey, payload, verified: true } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return { status: 200 as const, message: "duplicate" };
    throw e;
  }
  const payment = v.token
    ? await db.payment.findUnique({ where: { providerToken: v.token } })
    : await db.payment.findFirst({ where: { conversationId: v.conversationId ?? "", provider: providerName } });
  if (!payment) {
    await db.webhookEvent.update({ where: { provider_eventKey: { provider: providerName, eventKey: v.eventKey } }, data: { error: "Ödeme kaydı bulunamadı", processedAt: new Date() } });
    return { status: 200 as const, message: "unknown payment" };
  }
  const success = v.status === "SUCCESS" || v.status === "success";
  if (success) {
    // iyzico: kesin sonuç için sağlayıcıdan da sorgula (çift doğrulama)
    if (providerName === "iyzico" && v.token) {
      const r = await provider.retrieve(v.token);
      if (r.ok && r.status === "SUCCEEDED") await confirmPayment(payment.id, { providerPayId: r.providerPayId, paidKurus: r.paidKurus, raw: r.raw, actor: "webhook" });
    } else {
      await confirmPayment(payment.id, { actor: "webhook", paidKurus: v.paidKurus, raw: payload });
    }
  } else {
    await failPayment(payment.id, `Sağlayıcı bildirimi: ${v.reason ?? v.status}`, payload);
  }
  await db.webhookEvent.update({ where: { provider_eventKey: { provider: providerName, eventKey: v.eventKey } }, data: { processedAt: new Date() } });
  return { status: 200 as const, message: "ok" };
}
