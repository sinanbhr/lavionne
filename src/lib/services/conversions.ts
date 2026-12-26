import { db } from "../db";
import { getSetting } from "../settings";
import { cfg, loadSecrets } from "../secrets";

/**
 * Doğrulanmış satış bildirimleri. Yalnızca PayTR imzalı bildirimiyle onaylanmış (PAID) siparişler için çalışır.
 * - GA4 Measurement Protocol: sunucudan "purchase" (GA4_API_SECRET + panelde GA4 kimliği + müşterinin analitik rızası/_ga çerezi gerekir)
 * - Google Ads: çevrimdışı dönüşüm dosyası (gclid'li siparişler; Ads → Dönüşümler → İçe aktar → zamanlanmış yükleme)
 */
export const ga4ServerReady = (ga4Id: string) => !!cfg("GA4_API_SECRET") && /^G-[A-Z0-9]+$/i.test(ga4Id);

const PAID = ["PAID", "PREPARING", "SHIPPED", "DELIVERED", "PARTIALLY_REFUNDED"] as const;

export async function sendGa4Purchase(orderId: string, fetcher: typeof fetch = fetch): Promise<"sent" | "skipped"> {
  const order = await db.order.findUnique({ where: { id: orderId }, include: { items: true } });
  if (!order || order.ga4SentAt || order.isDemo || !order.paidAt || !order.gaClientId) return "skipped";
  if (order.isTest && process.env.GA4_SEND_TEST !== "1") return "skipped";
  // Canlı olmayan ortam (geliştirme/staging) gerçek GA4 mülküne satın alma göndermez
  if ((process.env.APP_ENV ?? "development") !== "production" && process.env.GA4_SEND_TEST !== "1") return "skipped";
  const seo = await getSetting("seo");
  await loadSecrets();
  if (!ga4ServerReady(seo.ga4Id)) return "skipped";
  const url = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(seo.ga4Id)}&api_secret=${encodeURIComponent(cfg("GA4_API_SECRET")!)}`;
  const body = {
    client_id: order.gaClientId,
    timestamp_micros: order.paidAt.getTime() * 1000,
    events: [{
      name: "purchase",
      params: {
        transaction_id: order.number, currency: order.currency, value: order.totalKurus / 100,
        tax: order.taxKurus / 100, shipping: order.shippingKurus / 100, coupon: order.couponCode ?? undefined,
        items: order.items.map((i) => ({ item_id: i.sku, item_name: i.productName, item_brand: "LA VIONNE", item_variant: i.variantName, price: i.unitPriceKurus / 100, quantity: i.quantity })),
      },
    }],
  };
  const r = await fetcher(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`GA4 Measurement Protocol yanıtı: ${r.status}`);
  await db.order.update({ where: { id: orderId }, data: { ga4SentAt: new Date() } });
  return "sent";
}

/** Google Ads çevrimdışı dönüşüm CSV'si (virgül ayraçlı, Google şablonu). Değer: iadeler düşülmüş tutar. */
export async function adsOfflineConversionsCsv(days = 90): Promise<{ csv: string; count: number; configured: boolean }> {
  const seo = await getSetting("seo");
  const name = seo.adsOfflineName.trim();
  const since = new Date(Date.now() - days * 864e5);
  const orders = name ? await db.order.findMany({
    where: { gclid: { not: null }, isDemo: false, isTest: false, status: { in: [...PAID] }, paidAt: { gte: since } },
    include: { refunds: { where: { status: { not: "REJECTED" } } } }, orderBy: { paidAt: "asc" },
  }) : [];
  const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const fmt = (d: Date) => {
    const t = new Date(d.getTime() + 3 * 3600e3); // Europe/Istanbul (UTC+3, yaz saati yok)
    return `${t.toISOString().slice(0, 10)} ${t.toISOString().slice(11, 19)}`;
  };
  const rows = orders.map((o) => {
    const value = Math.max(0, o.totalKurus - o.refunds.reduce((s, r) => s + r.amountKurus, 0)) / 100;
    return [q(o.gclid!), q(name), fmt(o.paidAt!), value.toFixed(2), "TRY", q(o.number)].join(",");
  }).filter((_, i) => orders[i]!.totalKurus > 0);
  const csv = ["Parameters:TimeZone=+0300", "Google Click ID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency,Order ID", ...rows].join("\r\n");
  return { csv, count: rows.length, configured: !!name };
}
