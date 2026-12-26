import { beforeEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { createOrderFromCart, createRefund } from "@/lib/services/orders";
import { startPayment } from "@/lib/services/payments";
import { processWebhook } from "@/lib/services/webhooks";
import { setSetting } from "@/lib/settings";
import { adsOfflineConversionsCsv, sendGa4Purchase } from "@/lib/services/conversions";
import { marketingReport, profitOf } from "@/lib/services/marketing-report";
import { addr, billing, cart, customer, mockWebhook, resetDb, seedCatalog } from "./helpers";

async function paid(attribution: Parameters<typeof createOrderFromCart>[0]["attribution"], opts: { cost?: number; isTest?: boolean; gaClientId?: string } = {}) {
  const { variant, product, category } = await seedCatalog(5);
  if (opts.cost != null) await db.productVariant.update({ where: { id: variant.id }, data: { costKurus: opts.cost } });
  const c = await customer();
  const order = await createOrderFromCart({ customerId: c.id, cart: cart([{ variantId: variant.id, productId: product.id, categoryId: category.id, unitKurus: 60000, quantity: 2 }]), idempotencyKey: randomUUID(), shippingAddress: addr, billing, consentVersions: {}, isTest: opts.isTest ?? false, attribution, gaClientId: opts.gaClientId });
  await startPayment(order.id, "127.0.0.1");
  const payment = await db.payment.findFirstOrThrow({ where: { orderId: order.id } });
  const w = mockWebhook(payment.providerToken!, payment.conversationId, "SUCCESS");
  expect((await processWebhook("mock", w.headers, w.body)).status).toBe(200);
  return db.order.findUniqueOrThrow({ where: { id: order.id }, include: { items: true } });
}

describe("reklam kaynağı, doğrulanmış satış ve kârlılık", () => {
  beforeEach(async () => {
    await resetDb();
    await setSetting("company", { email: "magaza@lavionne.test", orderNotifyEmail: "" });
  });

  it("yeni siparişte yönetici telefonlarına SMS kuyruğa alınır (en fazla 2, tekrarsız)", async () => {
    process.env.NETGSM_ADMIN_PHONE_1 = "0532 111 22 33"; process.env.NETGSM_ADMIN_PHONE_2 = "05321112233";
    try {
      const o = await paid({});
      const sms = await db.outboundMessage.findMany({ where: { templateKey: "admin_new_order", channel: "SMS" } });
      expect(sms).toHaveLength(1);
      expect(sms[0]!.to).toBe("05321112233");
      expect(sms[0]!.body).toContain(o.number);
      expect(sms[0]!.body).toContain("TL");
    } finally { delete process.env.NETGSM_ADMIN_PHONE_1; delete process.env.NETGSM_ADMIN_PHONE_2; }
  });

  it("sipariş kaynağı ve sipariş anındaki maliyet kaydedilir; mağaza sahibine bildirim kuyruğa alınır", async () => {
    const o = await paid({ source: "google", medium: "cpc", campaign: "kis", gclid: "Cj0TEST" }, { cost: 20000 });
    expect(o).toMatchObject({ trafficSource: "google", trafficMedium: "cpc", trafficCampaign: "kis", trafficChannel: "Google Ads", gclid: "Cj0TEST", status: "PAID" });
    expect(o.items[0]!.unitCostKurus).toBe(20000);
    // Ürün maliyeti sonradan değişse de rapor sipariş anındaki maliyeti kullanır
    await db.productVariant.update({ where: { id: o.items[0]!.variantId }, data: { costKurus: 99999 } });
    const msg = await db.outboundMessage.findFirstOrThrow({ where: { templateKey: "admin_new_order", channel: "EMAIL" } });
    expect(msg.to).toBe("magaza@lavionne.test");
    expect(msg.subject).toContain(o.number);
    const rep = await marketingReport(new Date(Date.now() - 864e5), new Date(Date.now() + 864e5), false);
    const g = rep.channels.find((r) => r.key === "Google Ads")!;
    expect(g.orders).toBe(1);
    expect(g.cost).toBe(40000);
    expect(g.netRevenue).toBe(100000); // 1.200 ₺ KDV dahil → 1.000 ₺ KDV hariç
  });

  it("kaynaksız sipariş Doğrudan sayılır; reklam harcaması kâr ve ROAS'a yansır; test siparişi varsayılan olarak hariç", async () => {
    await paid(null, { cost: 10000 });
    await paid({ source: "google", medium: "cpc" }, { cost: 10000, isTest: true });
    await db.adSpend.create({ data: { day: new Date(), channel: "Google Ads", amountKurus: 30000 } });
    const rep = await marketingReport(new Date(Date.now() - 864e5), new Date(Date.now() + 864e5), false);
    expect(rep.channels.find((r) => r.key === "Doğrudan")!.orders).toBe(1);
    const g = rep.channels.find((r) => r.key === "Google Ads")!;
    expect(g.orders).toBe(0);
    expect(g.adSpend).toBe(30000);
    expect(rep.totals.adSpend).toBe(30000);
    expect(profitOf(rep.totals)).toBe(100000 - 20000 - 30000);
    const withTest = await marketingReport(new Date(Date.now() - 864e5), new Date(Date.now() + 864e5), true);
    expect(withTest.channels.find((r) => r.key === "Google Ads")!.orders).toBe(1);
  });

  it("Google Ads çevrimdışı dönüşüm dosyası: ad tanımlı değilse boş, iade düşülmüş değer, test sipariş yok", async () => {
    const o = await paid({ source: "google", medium: "cpc", gclid: "Cj0REAL" });
    await paid({ source: "google", medium: "cpc", gclid: "Cj0TESTORDER" }, { isTest: true });
    expect((await adsOfflineConversionsCsv()).configured).toBe(false);
    await setSetting("seo", { adsOfflineName: "Doğrulanmış satış" });
    await createRefund(o.id, [{ orderItemId: o.items[0]!.id, qty: 1 }], "test", true, (await db.staffUser.create({ data: { email: "s@t.local", name: "S", role: "OWNER", passwordHash: "x" } })).id);
    const { csv, count } = await adsOfflineConversionsCsv();
    expect(count).toBe(1);
    const lines = csv.split("\r\n");
    expect(lines[0]).toBe("Parameters:TimeZone=+0300");
    expect(lines[2]).toMatch(/^Cj0REAL,Doğrulanmış satış,\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2},\d+\.\d{2},TRY,LV-\d+$/);
    const refunded = (await db.refund.findFirstOrThrow({ where: { orderId: o.id } })).amountKurus;
    expect(lines[2]).toContain(`,${((o.totalKurus - refunded) / 100).toFixed(2)},TRY`);
    expect(csv).not.toContain("Cj0TESTORDER");
  });

  it("GA4 sunucu taraflı purchase: yapılandırılmamışsa atlanır; yapılandırılınca bir kez gönderilir", async () => {
    const o = await paid({ source: "google", medium: "organic" }, { gaClientId: "123.456" });
    expect(await db.job.count({ where: { type: "analytics.purchase" } })).toBe(1);
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
    expect(await sendGa4Purchase(o.id, fetcher as unknown as typeof fetch)).toBe("skipped");
    await setSetting("seo", { ga4Id: "G-TEST1234" });
    process.env.GA4_API_SECRET = "gizli-test";
    const prevEnv = process.env.APP_ENV;
    try {
      // Canlı olmayan ortam gerçek GA4 mülküne satın alma göndermez
      process.env.APP_ENV = "staging";
      expect(await sendGa4Purchase(o.id, fetcher as unknown as typeof fetch)).toBe("skipped");
      process.env.APP_ENV = "production";
      expect(await sendGa4Purchase(o.id, fetcher as unknown as typeof fetch)).toBe("sent");
      expect(await sendGa4Purchase(o.id, fetcher as unknown as typeof fetch)).toBe("skipped"); // ikinci kez gönderilmez
      expect(fetcher).toHaveBeenCalledTimes(1);
      const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
      expect(url).toContain("measurement_id=G-TEST1234");
      const body = JSON.parse(String(init.body));
      expect(body.client_id).toBe("123.456");
      expect(body.events[0]).toMatchObject({ name: "purchase", params: { transaction_id: o.number, currency: "TRY", value: o.totalKurus / 100 } });
    } finally { delete process.env.GA4_API_SECRET; if (prevEnv === undefined) delete process.env.APP_ENV; else process.env.APP_ENV = prevEnv; }
  });

  it("rızası olmayan (client_id'siz) siparişte GA4 işi oluşturulmaz", async () => {
    await paid({ source: "google", medium: "cpc" });
    expect(await db.job.count({ where: { type: "analytics.purchase" } })).toBe(0);
  });
});
