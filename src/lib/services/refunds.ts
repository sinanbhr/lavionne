/**
 * Sağlayıcı (PayTR) para iadesi. Mükerrer iadeyi önlemek için:
 * - İade yalnızca APPROVED / PROVIDER_PENDING durumundan PROCESSING'e atomik geçişle bir kez çağrılır.
 * - Sonucu belirsiz çağrılar (ağ hatası) UNKNOWN olur ve otomatik tekrar edilmez; personel PayTR panelinden kontrol eder.
 */
import { db } from "../db";
import { formatTRY } from "../money";
import { paytrRefund } from "../integrations/payment";
import { queueMessage } from "./notify";
import { enqueue } from "../jobs";

async function completed(refundId: string, providerRef: string) {
  const r = await db.refund.update({ where: { id: refundId }, data: { status: "COMPLETED", providerRef, providerError: null }, include: { order: { include: { customer: true, payments: true, refunds: true } } } });
  const o = r.order;
  const paid = o.payments.find((x) => ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(x.status));
  if (paid) {
    const total = o.refunds.filter((x) => x.status === "COMPLETED").reduce((s, x) => s + x.amountKurus, 0);
    await db.payment.update({ where: { id: paid.id }, data: { status: total >= paid.amountKurus ? "REFUNDED" : "PARTIALLY_REFUNDED" } });
  }
  await db.orderEvent.create({ data: { orderId: o.id, kind: "payment", message: `Para iadesi tamamlandı: ${formatTRY(r.amountKurus)} (${providerRef})`, actor: "system" } });
  if (r.returnRequestId) await db.returnEvent.create({ data: { returnId: r.returnRequestId, kind: "refund", message: `${formatTRY(r.amountKurus)} kartınıza iade edildi. Bankanıza bağlı olarak hesabınıza yansıması birkaç iş günü sürebilir.` } });
  await queueMessage({ channel: "EMAIL", templateKey: "refund", to: o.customer.email, vars: { ad: o.customer.name, siparisNo: o.number, tutar: formatTRY(r.amountKurus) }, dedupeKey: `refundmsg:${r.id}` });
}

export async function processRefund(refundId: string) {
  const refund = await db.refund.findUniqueOrThrow({ where: { id: refundId }, include: { order: { include: { payments: true } } } });
  if (["COMPLETED", "PROCESSING", "UNKNOWN", "REJECTED"].includes(refund.status)) return;
  const paid = refund.order.payments.find((x) => ["SUCCEEDED", "PARTIALLY_REFUNDED"].includes(x.status));
  if (!paid || refund.amountKurus <= 0) { await completed(refund.id, refund.amountKurus <= 0 ? "tutar yok" : "ödeme yok"); return; }
  if (paid.provider === "mock") { await completed(refund.id, "TEST-IADE"); return; }
  if (paid.provider !== "paytr") {
    await db.refund.update({ where: { id: refund.id }, data: { status: "PROVIDER_PENDING", providerError: `${paid.provider} iadesi panelden elle yapılmalı` } });
    return;
  }
  // Atomik kilit: yalnızca bir işçi PayTR'yi çağırabilir
  const lock = await db.refund.updateMany({ where: { id: refund.id, status: { in: ["APPROVED", "PROVIDER_PENDING", "REQUESTED"] } }, data: { status: "PROCESSING" } });
  if (lock.count !== 1) return;
  const r = await paytrRefund(paid.conversationId, refund.amountKurus, refund.id);
  if (r.outcome === "success") { await completed(refund.id, r.isTest ? "PAYTR-TEST" : "PAYTR"); return; }
  await db.refund.update({ where: { id: refund.id }, data: { status: r.outcome === "failed" ? "FAILED" : "UNKNOWN", providerError: r.message } });
  await db.orderEvent.create({ data: { orderId: refund.orderId, kind: "payment", message: `Para iadesi ${r.outcome === "failed" ? "başarısız" : "sonucu belirsiz"}: ${r.message}`, actor: "system" } });
}

/** Personel: başarısız iadeyi tekrar dener. */
export async function retryRefund(refundId: string) {
  const r = await db.refund.updateMany({ where: { id: refundId, status: "FAILED" }, data: { status: "APPROVED", providerError: null } });
  if (r.count) await enqueue("refund.process", { refundId }, { dedupeKey: `refund:${refundId}:${Date.now()}` });
  return r.count === 1;
}

/** Personel: sağlayıcı panelinden yapılan (veya belirsiz kalıp kontrol edilen) iadeyi tamamlandı işaretler. */
export async function markRefundDone(refundId: string, staffId: string) {
  const r = await db.refund.findUniqueOrThrow({ where: { id: refundId } });
  if (!["PROVIDER_PENDING", "UNKNOWN", "FAILED"].includes(r.status)) return false;
  await completed(refundId, `MANUEL:${staffId}`);
  return true;
}
