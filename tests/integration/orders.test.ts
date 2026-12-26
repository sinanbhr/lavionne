import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { cancelOrder, changeOrderStatus, createOrderFromCart, createRefund, expireReservation } from "@/lib/services/orders";
import { startPayment } from "@/lib/services/payments";
import { processWebhook } from "@/lib/services/webhooks";
import { addRedirect } from "@/lib/services/redirects";
import { addr, billing, cart, customer, mockWebhook, resetDb, seedCatalog } from "./helpers";

async function paidOrder(stock = 5, qty = 2, coupon: Parameters<typeof cart>[1] = null) {
  const { variant, product, category } = await seedCatalog(stock);
  const c = await customer();
  const order = await createOrderFromCart({ customerId: c.id, cart: cart([{ variantId: variant.id, productId: product.id, categoryId: category.id, unitKurus: variant.priceKurus, quantity: qty }], coupon), idempotencyKey: randomUUID(), shippingAddress: addr, billing, consentVersions: {}, isTest: true });
  const pay = await startPayment(order.id, "127.0.0.1");
  expect(pay.ok).toBe(true);
  const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
  return { order, payment, variant, c };
}

describe("sipariş ve ödeme", () => {
  beforeEach(resetDb);

  it("sipariş stoğu rezerve eder; aynı idempotency anahtarı yeni sipariş açmaz", async () => {
    const { variant, product, category } = await seedCatalog(5);
    const c = await customer();
    const key = randomUUID();
    const input = { customerId: c.id, cart: cart([{ variantId: variant.id, productId: product.id, categoryId: category.id, unitKurus: 69000, quantity: 2 }]), idempotencyKey: key, shippingAddress: addr, billing, consentVersions: {}, isTest: true };
    const a = await createOrderFromCart(input);
    const b = await createOrderFromCart(input);
    expect(b.id).toBe(a.id);
    expect(await db.order.count()).toBe(1);
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).reserved).toBe(2);
    expect(a.totalKurus).toBe(138000 + 7900);
  });

  it("aynı anda gelen iki sipariş son ürünü birlikte alamaz (aşırı satış yok)", async () => {
    const { variant, product, category } = await seedCatalog(1);
    const [c1, c2] = await Promise.all([customer(), customer()]);
    const mk = (cid: string) => createOrderFromCart({ customerId: cid, cart: cart([{ variantId: variant.id, productId: product.id, categoryId: category.id, unitKurus: 69000, quantity: 1 }]), idempotencyKey: randomUUID(), shippingAddress: addr, billing, consentVersions: {}, isTest: true });
    const r = await Promise.allSettled([mk(c1.id), mk(c2.id)]);
    expect(r.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(r.filter((x) => x.status === "rejected")).toHaveLength(1);
  });

  it("askıdaki / duraklatılmış müşteri sipariş veremez", async () => {
    const { variant, product, category } = await seedCatalog(3);
    const c = await customer({ status: "PAUSED" });
    await expect(createOrderFromCart({ customerId: c.id, cart: cart([{ variantId: variant.id, productId: product.id, categoryId: category.id, unitKurus: 69000, quantity: 1 }]), idempotencyKey: randomUUID(), shippingAddress: addr, billing, consentVersions: {}, isTest: true })).rejects.toThrow();
  });

  it("imzalı webhook ödemeyi onaylar; tekrar eden webhook stoğu ve faturayı ikinci kez işlemez", async () => {
    const { order, payment, variant } = await paidOrder(5, 2);
    const w = mockWebhook(payment.providerToken!, payment.conversationId, "SUCCESS", "evt_same");
    expect((await processWebhook("mock", w.headers, w.body)).status).toBe(200);
    expect((await processWebhook("mock", w.headers, w.body)).message).toBe("duplicate");
    const w2 = mockWebhook(payment.providerToken!, payment.conversationId, "SUCCESS");
    await processWebhook("mock", w2.headers, w2.body);
    const v = await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } });
    expect(v.stock).toBe(3);
    expect(v.reserved).toBe(0);
    expect(await db.stockMovement.count({ where: { orderId: order.id, type: "SALE" } })).toBe(1);
    expect(await db.job.count({ where: { type: "invoice.issue" } })).toBe(1);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PAID");
  });

  it("imzası geçersiz webhook reddedilir", async () => {
    const { payment } = await paidOrder();
    const w = mockWebhook(payment.providerToken!, payment.conversationId, "SUCCESS");
    const r = await processWebhook("mock", new Headers({ "x-mock-signature": "bozuk" }), w.body);
    expect(r.status).toBe(401);
    expect((await db.payment.findUniqueOrThrow({ where: { id: payment.id } })).status).not.toBe("SUCCEEDED");
  });

  it("başarısız ödemede stok tekrar deneme süresince tutulur, süre dolunca bırakılır ve sipariş iptal olur", async () => {
    const { order, payment, variant } = await paidOrder(5, 2);
    const w = mockWebhook(payment.providerToken!, payment.conversationId, "FAILURE");
    await processWebhook("mock", w.headers, w.body);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("PAYMENT_FAILED");
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).reserved).toBe(2);
    await expireReservation(order.id);
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).reserved).toBe(0);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("CANCELLED");
    // Müşteriye: ödeme başarısız + iptal e-postası; "siparişiniz alındı / ödeme onaylandı" e-postası GİTMEZ
    const keys = (await db.outboundMessage.findMany({ where: { channel: "EMAIL" } })).map((m) => m.templateKey).sort();
    expect(keys).toContain("payment_failed");
    expect(keys).toContain("cancel");
    expect(keys).not.toContain("order");
    expect(keys).not.toContain("payment_success");
  });

  it("ödenmiş sipariş iptali stoğu ve kupon kullanımını geri alır", async () => {
    const coupon = await db.coupon.create({ data: { code: "TEST10", kind: "PERCENT", value: 1000, usageLimit: 1 } });
    const { order, payment, variant } = await paidOrder(5, 2, { code: "TEST10", kind: "PERCENT", value: 1000, minCartKurus: 0, maxDiscountKurus: null, productIds: [], categoryIds: [], stackable: false });
    const w = mockWebhook(payment.providerToken!, payment.conversationId, "SUCCESS");
    await processWebhook("mock", w.headers, w.body);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).usedCount).toBe(1);
    await cancelOrder(order.id, null, "Test iptal");
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock).toBe(5);
    expect((await db.couponUsage.findFirstOrThrow({ where: { orderId: order.id } })).reversed).toBe(true);
    expect((await db.coupon.findUniqueOrThrow({ where: { id: coupon.id } })).usedCount).toBe(0);
  });

  it("ödendikten sonra iptal/iade edilen sipariş genel bakışta eksi net satış göstermez", async () => {
    const { order, payment } = await paidOrder(5, 1);
    const w = mockWebhook(payment.providerToken!, payment.conversationId, "SUCCESS");
    await processWebhook("mock", w.headers, w.body);
    await cancelOrder(order.id, null, "Müşteri vazgeçti");
    const { dashboard } = await import("@/lib/services/analytics");
    const d = await dashboard(new Date(Date.now() - 864e5), new Date(Date.now() + 864e5), true);
    const refunded = (await db.refund.aggregate({ where: { orderId: order.id }, _sum: { amountKurus: true } }))._sum.amountKurus ?? 0;
    expect(refunded).toBe(order.totalKurus);
    expect(d.gross).toBe(order.totalKurus);
    expect(d.refunded).toBe(order.totalKurus);
    expect(d.net).toBe(0);
    expect(d.cancelled).toBe(1);
  });

  it("kupon kullanım limiti ödeme bekleyen siparişleri de sayar", async () => {
    await db.coupon.create({ data: { code: "TEK", kind: "AMOUNT", value: 1000, usageLimit: 1, perCustomer: null } });
    const pc = { code: "TEK", kind: "AMOUNT" as const, value: 1000, minCartKurus: 0, maxDiscountKurus: null, productIds: [], categoryIds: [], stackable: false };
    await paidOrder(5, 1, pc);
    const { variant, product, category } = await seedCatalog(5);
    const c2 = await customer();
    await expect(createOrderFromCart({ customerId: c2.id, cart: cart([{ variantId: variant.id, productId: product.id, categoryId: category.id, unitKurus: 69000, quantity: 1 }], pc), idempotencyKey: randomUUID(), shippingAddress: addr, billing, consentVersions: {}, isTest: true })).rejects.toThrow(/limit/);
  });

  it("teslimatta puan kazanılır; kısmi iade stoğu, puanı ve durumu doğru günceller", async () => {
    const admin = await db.staffUser.create({ data: { email: "a@test.local", name: "A", passwordHash: "x", role: "OWNER" } });
    const { order, payment, variant, c } = await paidOrder(5, 2);
    const w = mockWebhook(payment.providerToken!, payment.conversationId, "SUCCESS");
    await processWebhook("mock", w.headers, w.body);
    await db.shipment.create({ data: { orderId: order.id, carrier: "yurtici", mode: "manual", trackingNo: "YK1", status: "IN_TRANSIT" } });
    for (const s of ["PREPARING", "SHIPPED", "DELIVERED"] as const) await changeOrderStatus(order.id, s, admin.id);
    const earned = (await db.loyaltyAccount.findUniqueOrThrow({ where: { customerId: c.id } })).balance;
    expect(earned).toBeGreaterThan(0);
    const item = await db.orderItem.findFirstOrThrow({ where: { orderId: order.id } });
    await createRefund(order.id, [{ orderItemId: item.id, qty: 1 }], "Test", true, admin.id);
    const o = await db.order.findUniqueOrThrow({ where: { id: order.id } });
    expect(o.status).toBe("PARTIALLY_REFUNDED");
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: variant.id } })).stock).toBe(4);
    expect((await db.loyaltyAccount.findUniqueOrThrow({ where: { customerId: c.id } })).balance).toBeLessThan(earned);
    await expect(createRefund(order.id, [{ orderItemId: item.id, qty: 2 }], "Fazla", true, admin.id)).rejects.toThrow();
    await createRefund(order.id, [{ orderItemId: item.id, qty: 1 }], "Kalan", true, admin.id);
    expect((await db.order.findUniqueOrThrow({ where: { id: order.id } })).status).toBe("REFUNDED");
    expect((await db.loyaltyAccount.findUniqueOrThrow({ where: { customerId: c.id } })).balance).toBe(0);
  });

  it("geçersiz durum geçişi reddedilir", async () => {
    const admin = await db.staffUser.create({ data: { email: "b@test.local", name: "B", passwordHash: "x", role: "OWNER" } });
    const { order } = await paidOrder();
    await expect(changeOrderStatus(order.id, "DELIVERED", admin.id)).rejects.toThrow();
  });
});

describe("SEO yönlendirmeleri", () => {
  beforeEach(resetDb);
  it("slug zincirleri tek adıma indirilir ve döngü oluşmaz", async () => {
    await addRedirect("/urun/a", "/urun/b");
    await addRedirect("/urun/b", "/urun/c");
    expect((await db.redirect.findUniqueOrThrow({ where: { fromPath: "/urun/a" } })).toPath).toBe("/urun/c");
    await addRedirect("/urun/c", "/urun/a");
    const all = await db.redirect.findMany();
    expect(all.find((r) => r.fromPath === "/urun/a")).toBeUndefined();
    for (const r of all) expect(all.find((x) => x.fromPath === r.toPath)).toBeUndefined();
  });
});

describe("PayTR bildirimi", () => {
  beforeEach(resetDb);
  it("imzalı başarı bildirimi siparişi onaylar, tekrarlar tek kez işlenir, tutar uyuşmazlığı onaylanmaz", async () => {
    process.env.PAYTR_MERCHANT_KEY = "k"; process.env.PAYTR_MERCHANT_SALT = "s";
    const { createHmac } = await import("node:crypto");
    const { variant, product, category } = await seedCatalog(5);
    const c = await customer();
    const mk = async (amount: number) => {
      const o = await createOrderFromCart({ customerId: c.id, cart: cart([{ variantId: variant.id, productId: product.id, categoryId: category.id, unitKurus: 69000, quantity: 1 }]), idempotencyKey: randomUUID(), shippingAddress: addr, billing, consentVersions: {}, isTest: true });
      const pay = await db.payment.create({ data: { orderId: o.id, provider: "paytr", mode: "sandbox", amountKurus: o.totalKurus, conversationId: `${o.number.replace("-", "")}Ptest${amount}`, status: "PENDING_3DS" } });
      const f = { merchant_oid: pay.conversationId, status: "success", total_amount: String(amount), payment_amount: String(amount) };
      const body = new URLSearchParams({ ...f, hash: createHmac("sha256", "k").update(f.merchant_oid + "s" + f.status + f.total_amount).digest("base64") }).toString();
      return { o, body };
    };
    const ok = await mk(76900);
    expect((await processWebhook("paytr", new Headers(), ok.body)).status).toBe(200);
    expect((await processWebhook("paytr", new Headers(), ok.body)).message).toBe("duplicate");
    expect((await db.order.findUniqueOrThrow({ where: { id: ok.o.id } })).status).toBe("PAID");
    const bad = await mk(100);
    await processWebhook("paytr", new Headers(), bad.body);
    expect((await db.order.findUniqueOrThrow({ where: { id: bad.o.id } })).status).toBe("PENDING_PAYMENT");
    expect(await db.job.count({ where: { type: "ops.alert" } })).toBe(1);
    delete process.env.PAYTR_MERCHANT_KEY; delete process.env.PAYTR_MERCHANT_SALT;
  });
});
