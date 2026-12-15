import { db } from "../db";
import { randomToken } from "../crypto";
import { appEnv, siteUrl } from "../env";
import { getSetting } from "../settings";
import { paymentProvider } from "../integrations/payment";
import { confirmPayment, failPayment } from "./orders";
import { loadSecrets } from "../secrets";
import { UserError } from "../errors";

/** Aktif sağlayıcı: production'da mock asla seçilemez. */
export async function activeProvider() {
  const { provider } = await getSetting("payment");
  await loadSecrets();
  const p = paymentProvider(provider);
  if (appEnv() === "production" && (p.name === "mock" || !p.configured())) throw new Error("Production için doğrulanmış ödeme sağlayıcısı yapılandırılmamış");
  // Canlı sitede test modundaki sağlayıcıyla "ödendi" görünen sahte sipariş oluşmasın
  if (appEnv() === "production" && p.mode() !== "live") { console.error("PayTR test modunda; canlı sitede ödeme engellendi"); throw new UserError("Ödeme şu an alınamıyor, lütfen kısa süre sonra tekrar deneyin."); }
  if (!p.configured()) return paymentProvider("mock");
  return p;
}

export async function startPayment(orderId: string, ip: string) {
  const order = await db.order.findUniqueOrThrow({ where: { id: orderId }, include: { customer: true, items: true } });
  if (order.status !== "PENDING_PAYMENT" && order.status !== "PAYMENT_FAILED") throw new Error("Bu sipariş için ödeme başlatılamaz");
  const provider = await activeProvider();
  // Yalnızca harf/rakam: PayTR merchant_oid kuralı (iyzico da kabul eder)
  const conversationId = `${order.number.replace(/[^A-Za-z0-9]/g, "")}P${randomToken(9).replace(/[^A-Za-z0-9]/g, "").slice(0, 10)}${Date.now().toString(36)}`;
  const payment = await db.payment.create({ data: { orderId, provider: provider.name, mode: provider.mode(), amountKurus: order.totalKurus, conversationId } });
  if (order.status === "PAYMENT_FAILED") await db.order.update({ where: { id: orderId }, data: { status: "PENDING_PAYMENT" } });
  const addr = order.shippingAddress as { fullName: string; phone: string; city: string; district: string; line: string };
  // Sepet kalemleri sağlayıcıya indirim sonrası net tutarla gönderilir; kargo ayrı kalem.
  const items = order.items.map((i) => ({ id: i.sku, name: i.productName, category: "Dekorasyon", amountKurus: i.lineTotalKurus }));
  if (order.shippingKurus > 0) items.push({ id: "KARGO", name: "Kargo", category: "Kargo", amountKurus: order.shippingKurus });
  const r = await provider.init({
    orderNumber: order.number, conversationId, amountKurus: order.totalKurus,
    buyer: { id: order.customerId, name: order.customer.name, email: order.customer.email, phone: addr.phone, ip, address: `${addr.line} ${addr.district}`, city: addr.city },
    items, callbackUrl: provider.name === "paytr" ? `${siteUrl()}/odeme/sonuc?siparis=${order.number}` : `${siteUrl()}/api/payments/${provider.name}/callback`,
  });
  if (!r.ok) {
    await failPayment(payment.id, r.error);
    return { ok: false as const, error: r.error };
  }
  await db.payment.update({ where: { id: payment.id }, data: { providerToken: r.token, status: "PENDING_3DS", rawLast: { redirectUrl: r.redirectUrl ?? null } } });
  return { ok: true as const, redirectUrl: r.redirectUrl, formHtml: r.formHtml, mode: r.mode };
}

/**
 * Aynı idempotency anahtarıyla tekrarlanan ödeme isteği: yeni ödeme oturumu açmak yerine
 * 20 dakikadan yeni, bekleyen ödeme oturumunun adresini döndürür (çift tahsilat riskini azaltır).
 */
export async function resumePayment(orderId: string) {
  const p = await db.payment.findFirst({ where: { orderId, status: "PENDING_3DS", createdAt: { gt: new Date(Date.now() - 20 * 60_000) } }, orderBy: { createdAt: "desc" } });
  const url = (p?.rawLast as { redirectUrl?: string | null } | null)?.redirectUrl;
  return url ?? null;
}

/** Sağlayıcı dönüşü (callback): sonucu sağlayıcıdan doğrulayarak kesinleştirir. */
export async function handleProviderReturn(providerName: string, token: string) {
  const payment = await db.payment.findUnique({ where: { providerToken: token }, include: { order: true } });
  if (!payment || payment.provider !== providerName) return { ok: false, orderNumber: null as string | null };
  await loadSecrets();
  const r = await paymentProvider(providerName).retrieve(token);
  if (r.status === "SUCCEEDED" && r.ok) {
    await confirmPayment(payment.id, { providerPayId: r.providerPayId, paidKurus: r.paidKurus, raw: r.raw, actor: "callback" });
    return { ok: true, orderNumber: payment.order.number };
  }
  if (r.status === "FAILED") await failPayment(payment.id, r.error ?? "Ödeme reddedildi", r.raw);
  return { ok: false, orderNumber: payment.order.number };
}
