import { z } from "zod";
import { db } from "@/lib/db";
import { route, ok, parseJson } from "@/lib/http";
import { clientIp, getCustomer } from "@/lib/session";
import { HttpError } from "@/lib/admin-auth";
import { cartView } from "@/lib/services/cart";
import { createOrderFromCart } from "@/lib/services/orders";
import { activeProvider, resumePayment, startPayment } from "@/lib/services/payments";
import { queueMessage } from "@/lib/services/notify";
import { formatTRY } from "@/lib/money";
import { siteUrl } from "@/lib/env";
import { rateLimit } from "@/lib/rate-limit";
import { cookies } from "next/headers";
import { ATTR_COOKIE, gaClientIdFromCookie, parseAttributionCookie } from "@/lib/attribution";

/** Trafik kaynağı ve GA client_id — yalnızca müşterinin çerez rızası kapsamında okunur. */
async function trafficContext() {
  const jar = await cookies();
  let consent = { analytics: false, marketing: false };
  try { const c = JSON.parse(decodeURIComponent(jar.get("lv_consent")?.value ?? "")); consent = { analytics: !!c?.analytics, marketing: !!c?.marketing }; } catch { /* rıza yok */ }
  if (!consent.analytics && !consent.marketing) return { attribution: null, gaClientId: null };
  return {
    attribution: parseAttributionCookie(jar.get(ATTR_COOKIE)?.value, consent.marketing),
    gaClientId: consent.analytics ? gaClientIdFromCookie(jar.get("_ga")?.value) : null,
  };
}

const Addr = z.object({ fullName: z.string().trim().min(2).max(80), phone: z.string().trim().regex(/^(\+90|0)?\s*5\d{2}\s*\d{3}\s*\d{2}\s*\d{2}$/, "Geçerli bir cep telefonu girin"), city: z.string().trim().min(2).max(40), district: z.string().trim().min(2).max(60), line: z.string().trim().min(5).max(300), postalCode: z.string().trim().max(10).optional() });
const Billing = z.discriminatedUnion("type", [
  z.object({ type: z.literal("INDIVIDUAL"), fullName: z.string().trim().min(2).max(80), tckn: z.string().regex(/^[1-9]\d{10}$/, "T.C. kimlik numarası geçersiz").optional(), address: z.string().trim().min(5).max(300), city: z.string().trim().min(2), district: z.string().trim().min(2) }),
  z.object({ type: z.literal("CORPORATE"), companyName: z.string().trim().min(2).max(160), taxOffice: z.string().trim().min(2).max(80), vkn: z.string().regex(/^\d{10}$/, "VKN 10 haneli olmalı"), address: z.string().trim().min(5).max(300), city: z.string().trim().min(2), district: z.string().trim().min(2) }),
]);
const Body = z.object({ idempotencyKey: z.uuid(), shippingAddress: Addr, saveAddress: z.boolean().optional(), billing: Billing, loyaltyPoints: z.number().int().min(0).max(1_000_000).optional(), note: z.string().max(500).optional(), agree: z.literal(true) });

export const POST = route(async (req) => {
  const c = await getCustomer();
  if (!c) throw new HttpError(401, "Sipariş için giriş yapın");
  const rl = await rateLimit(`checkout:${c.id}`, 10, 600);
  if (!rl.ok) throw new HttpError(429, "Çok fazla deneme. Lütfen birkaç dakika sonra tekrar deneyin.");
  const b = await parseJson(req, Body);
  // Çift tıklama / ağ tekrarı: aynı anahtarla gelen istek yeni sipariş veya yeni ödeme oturumu oluşturmaz
  const prior = await db.order.findUnique({ where: { idempotencyKey: b.idempotencyKey } });
  if (prior) {
    if (prior.customerId !== c.id) throw new HttpError(409, "Geçersiz istek");
    if (prior.status !== "PENDING_PAYMENT") return ok({ orderNumber: prior.number, redirectUrl: `/odeme/sonuc?siparis=${prior.number}` });
    const resume = await resumePayment(prior.id);
    if (resume) return ok({ orderNumber: prior.number, redirectUrl: resume });
  }
  const cart = await cartView({ loyaltyPoints: b.loyaltyPoints });
  if (!prior && cart.warnings.length) throw new HttpError(409, cart.warnings[0]!);
  const provider = await activeProvider();
  const legal = await db.page.findMany({ where: { key: { in: ["mesafeli-satis", "on-bilgilendirme", "kvkk"] } }, select: { key: true, version: true } });
  if (prior) {
    const pay = await startPayment(prior.id, (await clientIp()) ?? "127.0.0.1");
    if (!pay.ok) throw new HttpError(502, `Ödeme başlatılamadı: ${pay.error}`);
    return ok({ orderNumber: prior.number, redirectUrl: pay.redirectUrl ?? `/odeme/sonuc?siparis=${prior.number}` });
  }
  const order = await createOrderFromCart({
    customerId: c.id, cart, idempotencyKey: b.idempotencyKey, shippingAddress: b.shippingAddress, billing: b.billing,
    consentVersions: Object.fromEntries(legal.map((l) => [l.key, l.version])), note: b.note, isTest: provider.mode() !== "live",
    ...(await trafficContext()),
  });
  const ip = (await clientIp()) ?? "127.0.0.1";
  await db.consentRecord.createMany({ data: [
    { customerId: c.id, email: c.email, kind: "DISTANCE_SALES", granted: true, docVersion: legal.find((l) => l.key === "mesafeli-satis")?.version, source: "checkout", ip, detail: { order: order.number } },
    { customerId: c.id, email: c.email, kind: "PRELIMINARY_INFO", granted: true, docVersion: legal.find((l) => l.key === "on-bilgilendirme")?.version, source: "checkout", ip, detail: { order: order.number } },
  ] });
  if (b.saveAddress) await db.address.create({ data: { customerId: c.id, title: "Teslimat", ...b.shippingAddress } });
  // Sepeti boşalt (sipariş rezervasyonu stoğu tutuyor)
  if (cart.cartId) await db.cartItem.deleteMany({ where: { cartId: cart.cartId } });
  await db.cart.updateMany({ where: { id: cart.cartId ?? "" }, data: { couponCode: null } });
  await queueMessage({ channel: "EMAIL", templateKey: "order", to: c.email, vars: { ad: c.name, siparisNo: order.number, tutar: formatTRY(order.totalKurus), link: `${siteUrl()}/hesabim/siparisler/${order.number}` }, dedupeKey: `order:${order.id}` });
  const pay = await startPayment(order.id, ip);
  if (!pay.ok) throw new HttpError(502, `Ödeme başlatılamadı: ${pay.error}. Siparişiniz kaydedildi; hesabınızdan tekrar deneyebilirsiniz.`);
  return ok({ orderNumber: order.number, redirectUrl: pay.redirectUrl ?? `/odeme/sonuc?siparis=${order.number}` });
});
