import { db } from "../db";
import { getSetting } from "../settings";
import { invoiceProvider } from "../integrations/invoice";
import { queueMessage } from "./notify";
import { siteUrl } from "../env";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { UserError } from "../errors";

/** Worker: fatura düzenleme (idempotent — aynı sipariş için tek ISSUED/QUEUED satış faturası). */
export async function issueInvoice(orderId: string) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, customer: true, invoices: true } });
  if (order.invoices.some((i) => i.kind !== "IADE" && i.status === "ISSUED")) return;
  const providerName = await effectiveInvoiceProvider();
  const billingType = (order.billing as { type: "INDIVIDUAL" | "CORPORATE" }).type;
  if (providerName === "manual") {
    // Manuel mod: fatura muhasebe programı / GİB portalından kesilir, panelden PDF olarak yüklenir.
    if (!order.invoices.some((i) => i.kind !== "IADE" && i.status !== "CANCELLED"))
      await db.invoice.create({ data: { orderId, kind: billingType === "CORPORATE" ? "E_FATURA" : "E_ARSIV", provider: "manual", mode: "live", status: "PENDING_MANUAL", totalKurus: order.totalKurus } });
    return;
  }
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
  if ((await effectiveInvoiceProvider()) === "manual") {
    if (!(await db.invoice.findFirst({ where: { orderId, kind: "IADE", uuid: refundId } })))
      await db.invoice.create({ data: { orderId, kind: "IADE", provider: "manual", mode: "live", status: "PENDING_MANUAL", uuid: refundId, totalKurus: refund.amountKurus } });
    return;
  }
  const exists = await db.invoice.findFirst({ where: { orderId, kind: "IADE", number: { contains: refundId.slice(-6) } } });
  if (exists) return;
  // Gerçek entegratörde iade faturası / e-arşiv iptali burada yapılır. Mock: kayıt (yasal değil).
  await db.invoice.create({ data: { orderId, kind: "IADE", provider: "mock", mode: "mock", status: "ISSUED", number: `TEST-IADE-${refundId.slice(-6)}`, totalKurus: refund.amountKurus, isLegal: false } });
}

/** Canlı ortamda test sağlayıcısı asla kullanılmaz: entegratör yoksa manuel moda düşer. */
export async function effectiveInvoiceProvider(): Promise<string> {
  const { provider } = await getSetting("invoice");
  if (process.env.APP_ENV === "production" && (provider === "mock" || !provider)) return "manual";
  return provider || "mock";
}

/** Panelden kesilmiş faturayı (PDF) siparişe ekler ve müşteriye e-posta gönderir. */
export async function attachManualInvoice(invoiceId: string, data: { number: string; pdf: Buffer; staffId: string }) {
  const inv = await db.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { order: { include: { customer: true } } } });
  if (inv.status === "CANCELLED") throw new UserError("İptal edilmiş fatura güncellenemez");
  if (!/^[A-Za-z0-9-]{3,40}$/.test(data.number)) throw new UserError("Fatura numarası geçersiz (harf, rakam ve - kullanın)");
  if (data.pdf.subarray(0, 5).toString("latin1") !== "%PDF-") throw new UserError("Dosya geçerli bir PDF değil");
  if (data.pdf.length > 5 * 1024 * 1024) throw new UserError("PDF en fazla 5 MB olabilir");
  const dir = path.join(process.cwd(), "storage", "invoices");
  await mkdir(dir, { recursive: true });
  const file = `${inv.id}.pdf`;
  await writeFile(path.join(dir, file), data.pdf);
  await db.invoice.update({ where: { id: inv.id }, data: { status: "ISSUED", number: data.number, pdfUrl: `/api/fatura/${inv.id}`, isLegal: true, mode: "live", provider: "manual", error: null } });
  await db.orderEvent.create({ data: { orderId: inv.orderId, kind: "invoice", message: `${inv.kind === "IADE" ? "İade faturası" : "Fatura"} yüklendi: ${data.number}`, actor: `staff:${data.staffId}` } });
  if (inv.kind !== "IADE") await queueMessage({ channel: "EMAIL", templateKey: "invoice", to: inv.order.customer.email, vars: { ad: inv.order.customer.name, siparisNo: inv.order.number, faturaNo: data.number, link: `${siteUrl()}/hesabim/siparisler/${inv.order.number}` }, dedupeKey: `invoice:${inv.id}:${data.number}` });
}

/** Fatura PDF dosya yolu (yalnızca sunucu tarafı). */
export function invoiceFilePath(invoiceId: string) { return path.join(process.cwd(), "storage", "invoices", `${path.basename(invoiceId)}.pdf`); }
