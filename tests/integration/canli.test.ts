import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { db } from "@/lib/db";
import { changeOrderStatus, createOrderFromCart, createRefund } from "@/lib/services/orders";
import { startPayment } from "@/lib/services/payments";
import { processWebhook } from "@/lib/services/webhooks";
import { attachManualInvoice, effectiveInvoiceProvider, invoiceFilePath, issueInvoice, issueRefundInvoice } from "@/lib/services/invoices";
import { setSetting } from "@/lib/settings";
import { cleanTestData } from "../../scripts/test-verisini-temizle";
import { addr, billing, cart, customer, mockWebhook, resetDb, seedCatalog } from "./helpers";

async function paid(qty = 2) {
  const admin = await db.staffUser.create({ data: { email: `a${randomUUID().slice(0, 6)}@t.local`, name: "A", passwordHash: "x", role: "OWNER" } });
  const { variant, product, category } = await seedCatalog(5);
  const c = await customer();
  const order = await createOrderFromCart({ customerId: c.id, cart: cart([{ variantId: variant.id, productId: product.id, categoryId: category.id, unitKurus: variant.priceKurus, quantity: qty }]), idempotencyKey: randomUUID(), shippingAddress: addr, billing, consentVersions: {}, isTest: true });
  await startPayment(order.id, "127.0.0.1");
  const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
  const w = mockWebhook(payment.providerToken!, payment.conversationId, "SUCCESS");
  await processWebhook("mock", w.headers, w.body);
  return { admin, c, order, variant };
}
const PDF = Buffer.from("%PDF-1.4\n%test\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");

describe("canlıya geçiş", () => {
  beforeEach(resetDb);

  it("manuel fatura: sipariş 'yüklenmeli' düşer, PDF yüklenince yasal fatura olur ve müşteriye e-posta gider", async () => {
    await setSetting("invoice", { provider: "manual" });
    const { admin, order } = await paid(1);
    await issueInvoice(order.id);
    const inv = await db.invoice.findFirstOrThrow({ where: { orderId: order.id } });
    expect(inv.status).toBe("PENDING_MANUAL");
    await expect(attachManualInvoice(inv.id, { number: "LVA2026000001", pdf: Buffer.from("merhaba"), staffId: admin.id })).rejects.toThrow(/PDF/);
    await expect(attachManualInvoice(inv.id, { number: "kötü no!", pdf: PDF, staffId: admin.id })).rejects.toThrow(/numarası/);
    await attachManualInvoice(inv.id, { number: "LVA2026000001", pdf: PDF, staffId: admin.id });
    const done = await db.invoice.findUniqueOrThrow({ where: { id: inv.id } });
    expect(done).toMatchObject({ status: "ISSUED", isLegal: true, number: "LVA2026000001", pdfUrl: `/api/fatura/${inv.id}` });
    expect(await db.outboundMessage.count({ where: { templateKey: "invoice" } })).toBe(1);
    await issueInvoice(order.id); // tekrar çalışınca ikinci kayıt açmaz
    expect(await db.invoice.count({ where: { orderId: order.id } })).toBe(1);
    await rm(invoiceFilePath(inv.id), { force: true });
  });

  it("canlı ortamda test fatura sağlayıcısı kullanılmaz, manuel moda düşer", async () => {
    const prev = process.env.APP_ENV;
    process.env.APP_ENV = "production";
    try { await setSetting("invoice", { provider: "mock" }); expect(await effectiveInvoiceProvider()).toBe("manual"); }
    finally { process.env.APP_ENV = prev; }
  });

  it("test verisi temizliği: siparişler silinir; stok, puan ve kupon geri alınır; ürünler kalır", async () => {
    await setSetting("invoice", { provider: "manual" });
    const { admin, order, variant, c } = await paid(2);
    await db.shipment.create({ data: { orderId: order.id, carrier: "yurtici", mode: "manual", trackingNo: "Y1", status: "IN_TRANSIT" } });
    for (const s of ["PREPARING", "SHIPPED", "DELIVERED"] as const) await changeOrderStatus(order.id, s, admin.id);
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    const ref = await createRefund(order.id, [{ orderItemId: item.id, qty: 1 }], "Test", true, admin.id);
    await issueRefundInvoice(order.id, ref.id);
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock).toBe(4);
    const preview = await cleanTestData(db, false);
    expect(preview.siparis).toBe(1);
    expect(await db.order.count()).toBe(1);
    await cleanTestData(db, true);
    expect(await db.order.count()).toBe(0);
    expect(await db.invoice.count()).toBe(0);
    const v = await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } });
    expect(v.stock).toBe(5); expect(v.reserved).toBe(0);
    expect((await db.loyaltyAccount.findUniqueOrThrow({ where: { customerId: c.id } })).balance).toBe(0);
    expect(await db.product.count()).toBe(1);
  });
});
