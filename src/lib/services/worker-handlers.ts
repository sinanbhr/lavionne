import { db } from "../db";
import { deliverMessage } from "./notify";
import { sendGa4Purchase } from "./conversions";
import { expireReservation } from "./orders";
import { issueInvoice, issueRefundInvoice } from "./invoices";
import { processBatch, startCampaign } from "./newsletter";
import { processRefund } from "./refunds";

type Payload = Record<string, unknown>;

export const handlers: Record<string, (p: Payload) => Promise<void>> = {
  "message.send": async (p) => deliverMessage(String(p.id)),
  "reservation.expire": async (p) => expireReservation(String(p.orderId)),
  "invoice.issue": async (p) => issueInvoice(String(p.orderId)),
  "invoice.refund": async (p) => issueRefundInvoice(String(p.orderId), String(p.refundId)),
  "refund.process": async (p) => processRefund(String(p.refundId)),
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
