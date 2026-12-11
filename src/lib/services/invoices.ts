import { db } from "../db";
import { getSetting } from "../settings";
import { invoiceProvider } from "../integrations/invoice";
import { queueMessage } from "./notify";
import { siteUrl } from "../env";

/** Worker: fatura düzenleme (idempotent — aynı sipariş için tek ISSUED/QUEUED satış faturası). */
export async function issueInvoice(orderId: string) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, customer: true, invoices: true } });
  if (order.invoices.some((i) => i.kind !== "IADE" && i.status === "ISSUED")) return;
  const { provider: providerName } = await getSetting("invoice");
  const provider = invoiceProvider(providerName);
  const billing = order.billing as { type: "INDIVIDUAL" | "CORPORATE"; fullName?: string; companyName?: string; taxOffice?: string; vkn?: string; tckn?: string; address: string; city: string; district: string };
  let inv = order.invoices.find((i) => i.kind !== "IADE" && i.status !== "CANCELLED");
  if (!inv) inv = await db.invoice.create({ data: { orderId, kind: billing.type === "CORPORATE" ? "E_FATURA" : "E_ARSIV", provider: provider.name, mode: provider.name === "mock" ? "mock" : "live", totalKurus: order.totalKurus } });
  const r = await provider.issue({
    orderNumber: order.number, issueDate: new Date(), type: billing.type,
    buyer: { name: billing.companyName ?? billing.fullName ?? order.customer.name, taxOffice: billing.taxOffice, taxId: billing.vkn ?? billing.tckn, address: `${billing.address} ${billing.district}/${billing.city}`, email: order.customer.email },
    lines: order.items.map((i) => ({ name: i.productName, quantity: i.quantity, unitKurus: i.unitPriceKurus, taxRateBps: i.taxRateBps, totalKurus: i.lineTotalKurus })),
    totalKurus: order.totalKurus,
  });
  if (!r.ok) {
    await db.invoice.update({ where: { id: inv.id }, data: { status: "FAILED", error: r.error } });
    if (r.retryable) throw new Error(r.error);
    return;
  }
  await db.invoice.update({ where: { id: inv.id }, data: { status: "ISSUED", kind: r.kind, number: r.number, uuid: r.uuid, pdfUrl: r.pdfUrl, isLegal: r.isLegal, mode: r.mode, error: null } });
  await db.orderEvent.create({ data: { orderId, kind: "invoice", message: `${r.isLegal ? "Fatura" : "TEST faturası (yasal belge değildir)"} ${r.number}`, actor: "system" } });
  if (r.isLegal) await queueMessage({ channel: "EMAIL", templateKey: "invoice", to: order.customer.email, vars: { ad: order.customer.name, siparisNo: order.number, faturaNo: r.number, link: `${siteUrl()}/hesabim/siparisler/${order.number}` }, dedupeKey: `invoice:${inv.id}` });
}

export async function issueRefundInvoice(orderId: string, refundId: string) {
  const refund = await db.refund.findUniqueOrThrow({ where: { id: refundId } });
  const exists = await db.invoice.findFirst({ where: { orderId, kind: "IADE", number: { contains: refundId.slice(-6) } } });
  if (exists) return;
  // Gerçek entegratörde iade faturası / e-arşiv iptali burada yapılır. Mock: kayıt (yasal değil).
  await db.invoice.create({ data: { orderId, kind: "IADE", provider: "mock", mode: "mock", status: "ISSUED", number: `TEST-IADE-${refundId.slice(-6)}`, totalKurus: refund.amountKurus, isLegal: false } });
}
