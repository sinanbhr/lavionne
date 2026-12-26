"use server";
import { CARRIER_LABELS } from "@/lib/labels-shared";
import type { OrderStatus, ShipmentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { adminAction, bool, int, str, optStr } from "@/lib/admin-action";
import { cancelOrder, changeOrderStatus, createRefund, OrderError } from "@/lib/services/orders";
import { canTransition, SHIPMENT_TRANSITIONS } from "@/lib/commerce/state";
import { CARRIER_TRACKING_URLS } from "@/lib/integrations/shipping";
import { audit } from "@/lib/audit";
import { enqueue } from "@/lib/jobs";
import { queueMessage } from "@/lib/services/notify";
import { siteUrl } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { attachManualInvoice } from "@/lib/services/invoices";
import { UserError } from "@/lib/errors";

export const setStatus = adminAction("orders", async (fd, { staff }) => {
  await changeOrderStatus(str(fd, "orderId"), str(fd, "status") as OrderStatus, staff.id, optStr(fd, "note") ?? undefined);
  return "Sipariş durumu güncellendi";
});

export const cancel = adminAction("orders", async (fd, { staff }) => {
  const reason = str(fd, "reason");
  if (!reason) throw new OrderError("İptal gerekçesi zorunlu");
  await cancelOrder(str(fd, "orderId"), staff.id, reason);
  return "Sipariş iptal edildi; stok ve faydalar geri alındı";
});

export const addShipment = adminAction("orders", async (fd, { staff }) => {
  const orderId = str(fd, "orderId");
  const carrier = str(fd, "carrier");
  const trackingNo = str(fd, "trackingNo");
  if (!carrier || !trackingNo) throw new OrderError("Kargo firması ve takip numarası zorunlu");
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { customer: true } });
  const urlBase = CARRIER_TRACKING_URLS[carrier];
  await db.shipment.create({ data: { orderId, carrier, mode: "manual", trackingNo, trackingUrl: urlBase ? `${urlBase}${encodeURIComponent(trackingNo)}` : null, status: "IN_TRANSIT", isReturn: bool(fd, "isReturn"), events: { create: { status: "IN_TRANSIT", message: "Kargoya verildi", occurredAt: new Date(), source: "manual" } } } });
  await audit({ staffId: staff.id, action: "shipment.create", entity: "Order", entityId: orderId, after: { carrier, trackingNo } });
  if (!bool(fd, "isReturn")) {
    if (order.status === "PAID") await changeOrderStatus(orderId, "PREPARING", staff.id, "Kargo hazırlığı");
    await changeOrderStatus(orderId, "SHIPPED", staff.id, `${carrier} · ${trackingNo}`);
    const vars = { ad: order.customer.name, siparisNo: order.number, takipNo: trackingNo, kargoFirmasi: CARRIER_LABELS[carrier] || carrier, link: `${siteUrl()}/siparis-takibi` };
    await queueMessage({ channel: "EMAIL", templateKey: "shipping", to: order.customer.email, vars, dedupeKey: `ship:${orderId}:${trackingNo}` });
    if (order.customer.phone) await queueMessage({ channel: "SMS", templateKey: "shipping", to: order.customer.phone, vars, dedupeKey: `shipsms:${orderId}:${trackingNo}` });
  }
  return "Gönderi kaydedildi";
});

export const addShipmentEvent = adminAction("orders", async (fd, { staff }) => {
  const shipmentId = str(fd, "shipmentId");
  const status = str(fd, "status") as ShipmentStatus;
  const s = await db.shipment.findUniqueOrThrow({ where: { id: shipmentId } });
  if (s.status !== status && !canTransition(SHIPMENT_TRANSITIONS, s.status, status)) throw new OrderError("Geçersiz gönderi durumu geçişi");
  await db.shipment.update({ where: { id: shipmentId }, data: { status, events: { create: { status, message: optStr(fd, "message"), location: optStr(fd, "location"), occurredAt: new Date(), source: "manual" } } } });
  await audit({ staffId: staff.id, action: "shipment.event", entity: "Shipment", entityId: shipmentId, after: { status } });
  if (status === "DELIVERED" && !s.isReturn) {
    const o = await db.order.findUniqueOrThrow({ where: { id: s.orderId } });
    if (o.status === "SHIPPED") await changeOrderStatus(o.id, "DELIVERED", staff.id, "Kargo teslim etti");
  }
  return "Kargo durumu güncellendi";
});

export const refund = adminAction("orders", async (fd, { staff }) => {
  const orderId = str(fd, "orderId");
  const items = await db.orderItem.findMany({ where: { orderId } });
  const lines = items.map((i) => ({ orderItemId: i.id, qty: int(fd, `qty_${i.id}`) })).filter((l) => l.qty > 0);
  if (!lines.length) throw new OrderError("İade edilecek ürün adedi seçin");
  const reason = str(fd, "reason");
  if (!reason) throw new OrderError("İade gerekçesi zorunlu");
  const r = await createRefund(orderId, lines, reason, bool(fd, "restock"), staff.id);
  return `İade oluşturuldu (${(r.amountKurus / 100).toFixed(2)} ₺). Sağlayıcı iadesi kuyrukta.`;
});

export const addNote = adminAction("orders", async (fd, { staff }) => {
  const msg = str(fd, "note");
  if (!msg) throw new OrderError("Not boş olamaz");
  await db.orderEvent.create({ data: { orderId: str(fd, "orderId"), kind: "note", message: msg.slice(0, 1000), actor: `staff:${staff.id}` } });
  return "Not eklendi";
});

export const retryInvoice = adminAction("finance", async (fd, { staff }) => {
  const orderId = str(fd, "orderId");
  await db.job.deleteMany({ where: { dedupeKey: `inv:${orderId}`, status: { in: ["DONE", "DEAD", "FAILED"] } } });
  await enqueue("invoice.issue", { orderId }, { dedupeKey: `inv:${orderId}` });
  await audit({ staffId: staff.id, action: "invoice.retry", entity: "Order", entityId: orderId });
  return "Fatura işlemi kuyruğa alındı";
});

/** Yeni siparişi hazırlamaya al (tek tık). */
export const prepare = adminAction("orders", async (fd, { staff }) => {
  const o = await db.order.findUniqueOrThrow({ where: { id: str(fd, "orderId") } });
  if (o.status !== "PAID") throw new OrderError(`${o.number} artık "Yeni" durumunda değil`);
  await changeOrderStatus(o.id, "PREPARING", staff.id, "Hazırlamaya alındı");
  return `${o.number} hazırlamaya alındı`;
});

/** Seçili yeni siparişleri topluca hazırlamaya al. */
export const bulkPrepare = adminAction("orders", async (fd, { staff }) => {
  const ids = [...new Set(fd.getAll("ids").map(String))].slice(0, 200);
  if (!ids.length) throw new OrderError("Sipariş seçin");
  const orders = await db.order.findMany({ where: { id: { in: ids } } });
  let done = 0;
  for (const o of orders) {
    if (o.status !== "PAID") continue;
    await changeOrderStatus(o.id, "PREPARING", staff.id, "Toplu: hazırlamaya alındı");
    done++;
  }
  const skipped = ids.length - done;
  return `${done} sipariş hazırlamaya alındı${skipped ? ` · ${skipped} sipariş "Yeni" durumunda olmadığı için atlandı` : ""}`;
});

/** Değerlendirme davetini (teslim e-postası) yeniden gönderir. */
export const resendReviewInvite = adminAction("orders", async (fd, { staff }) => {
  const orderId = str(fd, "orderId");
  const rl = await rateLimit(`review-invite:${orderId}`, 3, 3600);
  if (!rl.ok) throw new OrderError("Bu sipariş için kısa sürede çok fazla davet gönderildi; biraz sonra tekrar deneyin");
  const o = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { customer: true } });
  if (!["DELIVERED", "PARTIALLY_REFUNDED"].includes(o.status)) throw new OrderError("Davet yalnızca teslim edilmiş siparişlere gönderilir");
  const link = `${siteUrl()}/hesabim/siparisler/${o.number}?degerlendir=1#urunler`;
  const m = await queueMessage({ channel: "EMAIL", templateKey: "delivered", to: o.customer.email, vars: { ad: o.customer.name, siparisNo: o.number, link }, dedupeKey: `delivered:${o.id}:yeniden:${Date.now()}` });
  if (!m) throw new OrderError("“Teslimat / yorum daveti” şablonu kapalı; İletişim ekranından açın");
  await audit({ staffId: staff.id, action: "order.review_invite", entity: "Order", entityId: o.id, after: { to: o.customer.email } });
  return `Değerlendirme daveti ${o.customer.email} adresine gönderilmek üzere sıraya alındı`;
});

export const uploadInvoice = adminAction("finance", async (fd, { staff }) => {
  const id = str(fd, "invoiceId");
  const f = fd.get("pdf");
  if (!(f instanceof File) || f.size === 0) throw new UserError("Fatura PDF dosyasını seçin");
  await attachManualInvoice(id, { number: str(fd, "number").toUpperCase(), pdf: Buffer.from(await f.arrayBuffer()), staffId: staff.id });
  await audit({ staffId: staff.id, action: "invoice.upload", entity: "Invoice", entityId: id, after: { number: str(fd, "number") } });
  return "Fatura yüklendi; müşteriye e-posta gönderildi";
});
