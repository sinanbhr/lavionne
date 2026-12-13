import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { changeOrderStatus, createOrderFromCart } from "@/lib/services/orders";
import { startPayment } from "@/lib/services/payments";
import { processWebhook } from "@/lib/services/webhooks";
import { processRefund } from "@/lib/services/refunds";
import { approveReturn, cancelReturnByCustomer, createReturnRequest, decideReturn, eligibility, objectReturn, receiveReturn, rejectReturn, replyObjection } from "@/lib/services/returns";
import { paytrRefundPayload } from "@/lib/integrations/payment";
import { hmacSha256 } from "@/lib/crypto";
import { addr, billing, cart, customer, mockWebhook, resetDb, seedCatalog } from "./helpers";

async function delivered(qty = 2, stock = 5) {
  const admin = await db.staffUser.create({ data: { email: `a${randomUUID().slice(0, 6)}@test.local`, name: "Depo", passwordHash: "x", role: "OWNER" } });
  const { variant, product, category } = await seedCatalog(stock);
  const c = await customer();
  const order = await createOrderFromCart({ customerId: c.id, cart: cart([{ variantId: variant.id, productId: product.id, categoryId: category.id, unitKurus: variant.priceKurus, quantity: qty }]), idempotencyKey: randomUUID(), shippingAddress: addr, billing, consentVersions: {}, isTest: true });
  await startPayment(order.id, "127.0.0.1");
  const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
  const w = mockWebhook(payment.providerToken!, payment.conversationId, "SUCCESS");
  await processWebhook("mock", w.headers, w.body);
  await db.shipment.create({ data: { orderId: order.id, carrier: "yurtici", mode: "manual", trackingNo: "YK1", status: "IN_TRANSIT" } });
  for (const s of ["PREPARING", "SHIPPED", "DELIVERED"] as const) await changeOrderStatus(order.id, s, admin.id);
  const item = await db.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
  return { admin, c, order, item, variant, product, category };
}
const okIns = { complete: true, used: false, damaged: false, resellable: true, note: "", photos: [] };

describe("iade ve değişim", () => {
  beforeEach(resetDb);

  it("tam iade: talep → onay → teslim alma → karar; para iadesi tamamlanır, stok geri gelir, e-postalar sıraya girer", async () => {
    const { admin, c, order, item, variant } = await delivered(2);
    const r = await createReturnRequest(c.id, order.number, { type: "RETURN", reason: "VAZGECTIM", usage: "UNUSED", lines: [{ orderItemId: item.id, qty: 1 }], photos: [] });
    expect(r.number).toMatch(/^IA-\d+$/);
    // aynı ürün için kalan adet 1'e düşer
    expect((await eligibility(order.id)).items[0]!.max).toBe(1);
    await expect(decideReturn(r.id, admin.id, { decision: "FULL_REFUND", note: "", restock: true })).rejects.toThrow(/teslim alıp/);
    await approveReturn(r.id, admin.id, "");
    await receiveReturn(r.id, admin.id, okIns);
    await decideReturn(r.id, admin.id, { decision: "FULL_REFUND", note: "", restock: true });
    const ref = await db.refund.findFirstOrThrow({ where: { returnRequestId: r.id } });
    expect(ref.amountKurus).toBe(item.unitPriceKurus);
    await processRefund(ref.id);
    expect((await db.refund.findUniqueOrThrow({ where: { id: ref.id } })).status).toBe("COMPLETED");
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock).toBe(4);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PARTIALLY_REFUNDED");
    const keys = (await db.outboundMessage.findMany({ select: { templateKey: true } })).map((m) => m.templateKey);
    for (const k of ["return_requested", "return_approved", "return_received", "return_resolved", "refund"]) expect(keys).toContain(k);
  });

  it("yakılmış mum: kısmi iade gerekçe ve kesinti ister, düşülmüş tutar iade edilir; itiraz ve yanıt kaydedilir", async () => {
    const { admin, c, order, item } = await delivered(1);
    const r = await createReturnRequest(c.id, order.number, { type: "RETURN", reason: "BEGENMEDIM", usage: "USED", lines: [{ orderItemId: item.id, qty: 1 }], photos: [] });
    await approveReturn(r.id, admin.id, "");
    await expect(receiveReturn(r.id, admin.id, { ...okIns, used: true, resellable: false })).rejects.toThrow(/kontrol notu/);
    await receiveReturn(r.id, admin.id, { ...okIns, used: true, resellable: false, note: "Fitil yakılmış, yüzeyde erime var" });
    await expect(decideReturn(r.id, admin.id, { decision: "PARTIAL_REFUND", note: "", deductionKurus: 20000, restock: false })).rejects.toThrow(/gerekçe/);
    await decideReturn(r.id, admin.id, { decision: "PARTIAL_REFUND", note: "Yaklaşık 2 saat yakılmış", deductionKurus: 20000, restock: false });
    const ref = await db.refund.findFirstOrThrow({ where: { returnRequestId: r.id } });
    // siparişin tamamı iade edildiğinden ilk teslimat ücreti de iade edilir (cayma kuralı)
    expect(ref.amountKurus).toBe(order.totalKurus - 20000);
    await objectReturn(c.id, r.number, "Mumu yalnızca bir kez denedim, kesinti fazla.");
    await expect(objectReturn(c.id, r.number, "İkinci itiraz denemesi burada")).rejects.toThrow(/zaten/);
    await replyObjection(r.id, admin.id, "İnceledik, kesintiyi 100 TL'ye düşürüp farkı iade ediyoruz.");
    expect((await db.returnRequest.findUniqueOrThrow({ where: { id: r.id } })).objectionReply).toContain("100");
  });

  it("ret: kullanılmış ürün iade edilmez, para iadesi oluşmaz; reddedilen talepten sonra yeni talep açılabilir", async () => {
    const { admin, c, order, item } = await delivered(1);
    const r = await createReturnRequest(c.id, order.number, { type: "RETURN", reason: "VAZGECTIM", usage: "USED", lines: [{ orderItemId: item.id, qty: 1 }], photos: [] });
    await approveReturn(r.id, admin.id, "");
    await receiveReturn(r.id, admin.id, { ...okIns, used: true, resellable: false, note: "Tamamen yakılmış" });
    await expect(decideReturn(r.id, admin.id, { decision: "REJECT", note: "", restock: false })).rejects.toThrow();
    await decideReturn(r.id, admin.id, { decision: "REJECT", note: "Ürün tamamen yakılmış", restock: false });
    expect(await db.refund.count({ where: { orderId: order.id } })).toBe(0);
    // ön incelemede ret
    const { admin: a2, c: c2, order: o2, item: i2 } = await delivered(1);
    const r2 = await createReturnRequest(c2.id, o2.number, { type: "RETURN", reason: "VAZGECTIM", usage: "UNUSED", lines: [{ orderItemId: i2.id, qty: 1 }], photos: [] });
    await rejectReturn(r2.id, a2.id, "Süre dışı");
    expect((await eligibility(o2.id)).items[0]!.max).toBe(1);
  });

  it("değişim: ücretsiz yeni sipariş açılır, yeni ürünün stoğu düşer, ucuz üründe fark iade edilir", async () => {
    const { admin, c, order, item, product } = await delivered(1);
    const cheaper = await db.productVariant.create({ data: { productId: product.id, sku: `SKU-K-${randomUUID().slice(0, 4)}`, name: "Küçük", priceKurus: 50000, stock: 3 } });
    await expect(createReturnRequest(c.id, order.number, { type: "EXCHANGE", reason: "BEGENMEDIM", usage: "UNUSED", lines: [{ orderItemId: item.id, qty: 1 }], photos: [] })).rejects.toThrow(/değişim yapılacak/);
    const r = await createReturnRequest(c.id, order.number, { type: "EXCHANGE", reason: "BEGENMEDIM", usage: "UNUSED", lines: [{ orderItemId: item.id, qty: 1, exchangeVariantId: cheaper.id }], photos: [] });
    await approveReturn(r.id, admin.id, "");
    await receiveReturn(r.id, admin.id, okIns);
    await decideReturn(r.id, admin.id, { decision: "EXCHANGE", note: "", restock: true });
    const upd = await db.returnRequest.findUniqueOrThrow({ where: { id: r.id }, include: { exchangeOrder: { include: { items: true } } } });
    expect(upd.exchangeOrder?.isExchange).toBe(true);
    expect(upd.exchangeOrder?.status).toBe("PAID");
    expect(upd.exchangeOrder?.totalKurus).toBe(0);
    expect(upd.exchangeOrder?.items[0]?.variantId).toBe(cheaper.id);
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: cheaper.id } })).stock).toBe(2);
    expect(upd.refundKurus).toBe(item.lineTotalKurus - 50000);
  });

  it("kurallar: kusur bildirimi fotoğraf ister, kişiye özel ürün kusursuzsa iade edilmez, süre dolunca yalnız kusur kabul edilir, müşteri iptal edebilir", async () => {
    const { c, order, item, product } = await delivered(1);
    await expect(createReturnRequest(c.id, order.number, { type: "RETURN", reason: "HASARLI", usage: "UNUSED", lines: [{ orderItemId: item.id, qty: 1 }], photos: [] })).rejects.toThrow(/fotoğraf/);
    await db.product.update({ where: { id: product.id }, data: { returnable: false } });
    await expect(createReturnRequest(c.id, order.number, { type: "RETURN", reason: "VAZGECTIM", usage: "UNUSED", lines: [{ orderItemId: item.id, qty: 1 }], photos: [] })).rejects.toThrow(/kişiye özel/);
    await db.product.update({ where: { id: product.id }, data: { returnable: true } });
    await db.order.update({ where: { id: order.id }, data: { deliveredAt: new Date(Date.now() - 20 * 864e5) } });
    await expect(createReturnRequest(c.id, order.number, { type: "RETURN", reason: "VAZGECTIM", usage: "UNUSED", lines: [{ orderItemId: item.id, qty: 1 }], photos: [] })).rejects.toThrow(/Cayma süresi/);
    const r = await createReturnRequest(c.id, order.number, { type: "RETURN", reason: "HASARLI", usage: "UNUSED", lines: [{ orderItemId: item.id, qty: 1 }], photos: ["/uploads/x.jpg"] });
    const other = await customer();
    await expect(cancelReturnByCustomer(other.id, r.number)).rejects.toThrow(/bulunamadı/);
    await cancelReturnByCustomer(c.id, r.number);
    expect((await db.returnRequest.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("CANCELLED");
  });

  it("PayTR iade isteği belgedeki imza ile oluşturulur", () => {
    const p = paytrRefundPayload("123", "KEY", "SALT", "LVabc", 1025, "ref_1-x");
    expect(p.get("return_amount")).toBe("10.25");
    expect(p.get("paytr_token")).toBe(hmacSha256("KEY", "123LVabc10.25SALT", "base64"));
    expect(p.get("reference_no")).toBe("ref1x");
  });
});
