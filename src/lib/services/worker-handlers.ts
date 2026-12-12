import { db } from "../db";
import { deliverMessage } from "./notify";
import { sendGa4Purchase } from "./conversions";
import { expireReservation } from "./orders";
import { issueInvoice, issueRefundInvoice } from "./invoices";
import { processBatch, startCampaign } from "./newsletter";

type Payload = Record<string, unknown>;

export const handlers: Record<string, (p: Payload) => Promise<void>> = {
  "message.send": async (p) => deliverMessage(String(p.id)),
  "reservation.expire": async (p) => expireReservation(String(p.orderId)),
  "invoice.issue": async (p) => issueInvoice(String(p.orderId)),
  "invoice.refund": async (p) => issueRefundInvoice(String(p.orderId), String(p.refundId)),
  "refund.process": async (p) => {
    const refund = await db.refund.findUniqueOrThrow({ where: { id: String(p.refundId) }, include: { order: { include: { payments: true } } } });
    if (refund.status === "COMPLETED") return;
    const paid = refund.order.payments.find((x) => x.status === "SUCCEEDED" || x.status === "PARTIALLY_REFUNDED");
    if (!paid) { await db.refund.update({ where: { id: refund.id }, data: { status: "COMPLETED", providerRef: "ödeme yok" } }); return; }
    if (paid.provider === "mock") {
      await db.refund.update({ where: { id: refund.id }, data: { status: "COMPLETED", providerRef: "TEST-IADE" } });
      return;
    }
    // Gerçek sağlayıcı iadesi: API bilgileri ve canlı doğrulama sonrası etkinleştirilecek. O zamana dek operasyon kuyruğunda bekler.
    await db.refund.update({ where: { id: refund.id }, data: { status: "PROVIDER_PENDING" } });
    throw new Error(`${paid.provider} iade API'si henüz etkin değil — panelden manuel iade ve kayıt gerekli`);
  },
  "analytics.purchase": async (p) => { await sendGa4Purchase(String(p.orderId)); },
  "newsletter.start": async (p) => {
    const c = await db.newsletterCampaign.findUnique({ where: { id: String(p.campaignId) } });
    // Zamanlama değiştirildiyse veya iptal edildiyse eski iş bir şey yapmaz
    if (!c || c.status !== "SCHEDULED" || c.scheduledAt?.getTime() !== Number(p.at)) return;
    await startCampaign(c.id);
  },
  "newsletter.batch": async (p) => processBatch(String(p.campaignId)),
  "ops.alert": async (p) => { console.warn("[OPERASYON UYARISI]", JSON.stringify(p)); },
};
