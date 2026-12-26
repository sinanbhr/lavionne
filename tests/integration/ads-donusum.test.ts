import { beforeEach, describe, expect, it } from "vitest";
import { randomUUID, createHmac } from "node:crypto";
import { db } from "@/lib/db";
import { createOrderFromCart } from "@/lib/services/orders";
import { processWebhook } from "@/lib/services/webhooks";
import { claimWebConversion } from "@/lib/services/web-conversion";
import { addr, billing, cart, customer, resetDb, seedCatalog } from "./helpers";

// İzole test: yalnızca *_test veritabanı; gerçek ödeme yok, Google'a hiçbir istek gönderilmez (claimWebConversion ağ kullanmaz).
const SEO = { adsId: "AW-779578683", adsLabel: "-KBvCKbH3dEdELva3fMC" };
const KEY = "test-merchant-key", SALT = "test-merchant-salt";

async function paytrOrder(status: "success" | "failed", opts: { amountOverride?: number } = {}) {
  const { variant, product, category } = await seedCatalog(10);
  const c = await customer();
  const o = await createOrderFromCart({ customerId: c.id, cart: cart([{ variantId: variant.id, productId: product.id, categoryId: category.id, unitKurus: 111000, quantity: 1 }]), idempotencyKey: randomUUID(), shippingAddress: addr, billing, consentVersions: {}, isTest: false });
  const pay = await db.payment.create({ data: { orderId: o.id, provider: "paytr", mode: "live", amountKurus: o.totalKurus, conversationId: `${o.number.replace("-", "")}P${randomUUID().slice(0, 6)}`, status: "PENDING_3DS" } });
  const amount = String(opts.amountOverride ?? o.totalKurus);
  const f: Record<string, string> = { merchant_oid: pay.conversationId, status, total_amount: amount, payment_amount: amount };
  if (status === "failed") { f.failed_reason_code = "YDY"; f.failed_reason_msg = "Mağazanın bu kartla işlem yapmaya yetkisi yok"; }
  const hash = createHmac("sha256", KEY).update(f.merchant_oid + SALT + f.status + f.total_amount).digest("base64");
  return { o, body: new URLSearchParams({ ...f, hash }).toString() };
}
const fresh = (id: string) => db.order.findUniqueOrThrow({ where: { id } });

describe("Google Ads satın alma dönüşümü (PayTR bildirimi simülasyonu)", () => {
  const prev = { env: process.env.APP_ENV, key: process.env.PAYTR_MERCHANT_KEY, salt: process.env.PAYTR_MERCHANT_SALT };
  beforeEach(async () => {
    await resetDb();
    process.env.APP_ENV = "production"; process.env.PAYTR_MERCHANT_KEY = KEY; process.env.PAYTR_MERCHANT_SALT = SALT;
    return () => {
      for (const [k, v] of [["APP_ENV", prev.env], ["PAYTR_MERCHANT_KEY", prev.key], ["PAYTR_MERCHANT_SALT", prev.salt]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    };
  });

  it("başarılı imzalı bildirim → doğru hedef, gerçek tutar, TRY ve sipariş numarasıyla TEK dönüşüm", async () => {
    const { o, body } = await paytrOrder("success");
    expect((await processWebhook("paytr", new Headers(), body)).status).toBe(200);
    const paid = await fresh(o.id);
    expect(paid.status).toBe("PAID");
    const conv = await claimWebConversion(paid, SEO);
    expect(conv).toEqual({ adsSendTo: "AW-779578683/-KBvCKbH3dEdELva3fMC", value: paid.totalKurus / 100, currency: "TRY", transactionId: paid.number });
    expect(conv!.value).toBeGreaterThan(0);
    expect(paid.number).toMatch(/^LV-?\d+$/);
    // aynı sipariş: yenileme / tekrar ziyaret / tekrar eden PayTR bildirimi → yeni dönüşüm yok
    expect(await claimWebConversion(await fresh(o.id), SEO)).toBeNull();
    expect((await processWebhook("paytr", new Headers(), body)).message).toBe("duplicate");
    expect(await claimWebConversion(await fresh(o.id), SEO)).toBeNull();
    // eşzamanlı iki istek bile tek dönüşüm üretir
    await db.order.update({ where: { id: o.id }, data: { webConversionAt: null } });
    const both = await Promise.all([claimWebConversion(await fresh(o.id), SEO), claimWebConversion(await fresh(o.id), SEO)]);
    expect(both.filter(Boolean)).toHaveLength(1);
  });


  it("başarısız ödeme (KOD YDY) → sipariş ödenmez, dönüşüm YOK", async () => {
    const { o, body } = await paytrOrder("failed");
    await processWebhook("paytr", new Headers(), body);
    const f = await fresh(o.id);
    expect(f.status).toBe("PAYMENT_FAILED");
    expect(await claimWebConversion(f, SEO)).toBeNull();
    expect(f.webConversionAt).toBeNull();
  });

  it("imzası bozuk veya tutarı uyuşmayan bildirim → sipariş ödenmez, dönüşüm YOK", async () => {
    const t = await paytrOrder("success");
    const tampered = t.body.replace(/hash=[^&]+/, "hash=" + encodeURIComponent(Buffer.from("sahte").toString("base64")));
    await processWebhook("paytr", new Headers(), tampered).catch(() => null);
    expect((await fresh(t.o.id)).status).toBe("PENDING_PAYMENT");
    expect(await claimWebConversion(await fresh(t.o.id), SEO)).toBeNull();
    await resetDbKeepNothing();
    const m = await paytrOrder("success", { amountOverride: 100 });
    await processWebhook("paytr", new Headers(), m.body);
    expect((await fresh(m.o.id)).status).toBe("PENDING_PAYMENT");
    expect(await claimWebConversion(await fresh(m.o.id), SEO)).toBeNull();
  });

  it("iptal edilmiş, test (sandbox) veya canlı olmayan ortamdaki sipariş → dönüşüm YOK", async () => {
    const { o, body } = await paytrOrder("success");
    await processWebhook("paytr", new Headers(), body);
    const p = await fresh(o.id);
    expect(await claimWebConversion({ ...p, status: "CANCELLED" }, SEO)).toBeNull();
    expect(await claimWebConversion({ ...p, isTest: true }, SEO)).toBeNull();
    process.env.APP_ENV = "staging";
    expect(await claimWebConversion(p, SEO)).toBeNull();
    expect((await fresh(o.id)).webConversionAt).toBeNull(); // hiçbiri işaret koymadı
  });

  it("Ads kimliği/etiketi eksik veya hatalıysa dönüşüm hedefi oluşmaz", async () => {
    const { o, body } = await paytrOrder("success");
    await processWebhook("paytr", new Headers(), body);
    expect((await claimWebConversion(await fresh(o.id), { adsId: "779578683", adsLabel: "x" }))?.adsSendTo).toBeNull();
  });
});

async function resetDbKeepNothing() { await resetDb(); }
