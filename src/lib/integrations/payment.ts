/**
 * Ödeme sağlayıcı adaptörleri.
 * - mock: yalnızca geliştirme/staging için AÇIK ETİKETLİ test sağlayıcı. Production'da kullanılamaz.
 * - iyzico: Checkout Form (3D Secure iyzico tarafından yönetilir), IYZWSv2 HMAC-SHA256 kimlik doğrulama,
 *   yanıt imza doğrulaması ve X-IYZ-SIGNATURE-V3 webhook doğrulaması (docs.iyzico.com, 2026-12).
 * - paytr: iFrame API adaptörü (hash/callback doğrulaması). Gerçek hesapla doğrulanmadan kullanılmamalı.
 * Kart verisi hiçbir zaman sunucumuzda işlenmez veya saklanmaz.
 */
import { hmacSha256, randomToken, safeEqual } from "../crypto";
import { appEnv } from "../env";
import { toDecimalString } from "../money";
import { cfg } from "../secrets";

export type InitInput = {
  orderNumber: string; conversationId: string; amountKurus: number;
  buyer: { id: string; name: string; email: string; phone: string; ip: string; address: string; city: string };
  items: { id: string; name: string; category: string; amountKurus: number }[];
  callbackUrl: string;
};
export type InitResult =
  | { ok: true; mode: "mock" | "sandbox" | "live"; redirectUrl?: string; formHtml?: string; token: string }
  | { ok: false; error: string };

export type VerifyResult = {
  ok: boolean; status: "SUCCEEDED" | "FAILED" | "PENDING"; providerPayId?: string; paidKurus?: number;
  conversationId?: string; error?: string; raw?: unknown;
};

export interface PaymentProvider {
  name: "mock" | "iyzico" | "paytr";
  mode(): "mock" | "sandbox" | "live";
  configured(): boolean;
  init(input: InitInput): Promise<InitResult>;
  /** 3DS/ödeme sayfası dönüşünde sağlayıcıdan sonucu sorgular (istemci verisine güvenilmez). */
  retrieve(token: string): Promise<VerifyResult>;
  /** İmzalı webhook doğrulaması. */
  verifyWebhook(headers: Headers, body: string): { valid: boolean; eventKey: string; token?: string; conversationId?: string; status?: string; paidKurus?: number; providerPayId?: string; reason?: string };
}

// ── Mock (test) ──
export const mockProvider: PaymentProvider = {
  name: "mock",
  mode: () => "mock",
  configured: () => appEnv() !== "production",
  async init(input) {
    if (appEnv() === "production") return { ok: false, error: "Test ödeme sağlayıcısı production ortamında kullanılamaz." };
    const token = `mock_${randomToken(16)}`;
    return { ok: true, mode: "mock", token, redirectUrl: `/odeme/test-odeme?token=${encodeURIComponent(token)}&siparis=${encodeURIComponent(input.orderNumber)}` };
  },
  async retrieve() { return { ok: false, status: "PENDING", error: "Mock sonucu test sayfasında belirlenir" }; },
  verifyWebhook(headers, body) {
    const secret = process.env.MOCK_WEBHOOK_SECRET ?? "mock-dev-secret";
    const sig = headers.get("x-mock-signature") ?? "";
    const valid = appEnv() !== "production" && safeEqual(sig, hmacSha256(secret, body));
    let parsed: { token?: string; conversationId?: string; status?: string; eventId?: string } = {};
    try { parsed = JSON.parse(body); } catch { /* geçersiz */ }
    return { valid, eventKey: parsed.eventId ?? hmacSha256("k", body), token: parsed.token, conversationId: parsed.conversationId, status: parsed.status };
  },
};

// ── iyzico ──
function iyzicoBase() {
  return cfg("IYZICO_BASE_URL") ?? "https://sandbox-api.iyzipay.com";
}
function iyzicoAuth(path: string, body: string) {
  const apiKey = cfg("IYZICO_API_KEY") ?? "";
  const secret = cfg("IYZICO_SECRET_KEY") ?? "";
  const rnd = `${Date.now()}${randomToken(6)}`;
  const signature = hmacSha256(secret, rnd + path + body, "hex");
  const auth = Buffer.from(`apiKey:${apiKey}&randomKey:${rnd}&signature:${signature}`, "utf8").toString("base64");
  return { Authorization: `IYZWSv2 ${auth}`, "x-iyzi-rnd": rnd, "Content-Type": "application/json", Accept: "application/json" };
}
/** iyzico imza için fiyat normalizasyonu: sondaki sıfırlar atılır ("10.50"→"10.5", "50.00"→"50"). */
export function iyzicoPrice(v: string | number): string {
  const s = typeof v === "number" ? v.toString() : v;
  return s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s;
}
async function iyzicoPost<T>(path: string, payload: object): Promise<T> {
  const body = JSON.stringify(payload);
  const res = await fetch(iyzicoBase() + path, { method: "POST", headers: iyzicoAuth(path, body), body, cache: "no-store" });
  return (await res.json()) as T;
}

export const iyzicoProvider: PaymentProvider = {
  name: "iyzico",
  mode: () => (iyzicoBase().includes("sandbox") ? "sandbox" : "live"),
  configured: () => !!cfg("IYZICO_API_KEY") && !!cfg("IYZICO_SECRET_KEY"),
  async init(input) {
    if (!this.configured()) return { ok: false, error: "iyzico API bilgileri tanımlı değil" };
    const price = toDecimalString(input.items.reduce((a, i) => a + i.amountKurus, 0));
    const path = "/payment/iyzipos/checkoutform/initialize/auth/ecom";
    const r = await iyzicoPost<{ status: string; token?: string; paymentPageUrl?: string; checkoutFormContent?: string; errorMessage?: string; conversationId?: string; signature?: string }>(path, {
      locale: "tr", conversationId: input.conversationId, price, paidPrice: toDecimalString(input.amountKurus),
      currency: "TRY", basketId: input.orderNumber, paymentGroup: "PRODUCT", callbackUrl: input.callbackUrl,
      enabledInstallments: [1],
      buyer: {
        id: input.buyer.id, name: input.buyer.name.split(" ")[0] || input.buyer.name, surname: input.buyer.name.split(" ").slice(1).join(" ") || "-",
        gsmNumber: input.buyer.phone, email: input.buyer.email, identityNumber: "11111111111",
        registrationAddress: input.buyer.address, ip: input.buyer.ip, city: input.buyer.city, country: "Turkey",
      },
      shippingAddress: { contactName: input.buyer.name, city: input.buyer.city, country: "Turkey", address: input.buyer.address },
      billingAddress: { contactName: input.buyer.name, city: input.buyer.city, country: "Turkey", address: input.buyer.address },
      basketItems: input.items.map((i) => ({ id: i.id, name: i.name, category1: i.category, itemType: "PHYSICAL", price: toDecimalString(i.amountKurus) })),
    });
    if (r.status !== "success" || !r.token) return { ok: false, error: r.errorMessage ?? "iyzico ödeme başlatılamadı" };
    if (r.signature) {
      const expected = hmacSha256(cfg("IYZICO_SECRET_KEY")!, [r.conversationId, r.token].join(":"));
      if (!safeEqual(expected, r.signature)) return { ok: false, error: "iyzico yanıt imzası doğrulanamadı" };
    }
    return { ok: true, mode: this.mode(), token: r.token, redirectUrl: r.paymentPageUrl, formHtml: r.checkoutFormContent };
  },
  async retrieve(token) {
    const r = await iyzicoPost<{ status: string; paymentStatus?: string; paymentId?: string; currency?: string; basketId?: string; conversationId?: string; paidPrice?: number | string; price?: number | string; token?: string; signature?: string; errorMessage?: string }>(
      "/payment/iyzipos/checkoutform/auth/ecom/detail", { locale: "tr", token },
    );
    if (r.status !== "success") return { ok: false, status: "FAILED", error: r.errorMessage, raw: r };
    const expected = hmacSha256(cfg("IYZICO_SECRET_KEY")!, [r.paymentStatus, r.paymentId, r.currency, r.basketId, r.conversationId, iyzicoPrice(String(r.paidPrice)), iyzicoPrice(String(r.price)), r.token].join(":"));
    if (!r.signature || !safeEqual(expected, r.signature)) return { ok: false, status: "FAILED", error: "Yanıt imzası doğrulanamadı", raw: r };
    const paid = Math.round(Number(r.paidPrice) * 100);
    return { ok: true, status: r.paymentStatus === "SUCCESS" ? "SUCCEEDED" : "FAILED", providerPayId: r.paymentId, paidKurus: paid, conversationId: r.conversationId, raw: r };
  },
  verifyWebhook(headers, body) {
    const secret = cfg("IYZICO_SECRET_KEY") ?? "";
    let p: { iyziEventType?: string; iyziPaymentId?: string | number; token?: string; paymentConversationId?: string; status?: string; paymentId?: string | number; iyziEventTime?: number } = {};
    try { p = JSON.parse(body); } catch { return { valid: false, eventKey: "invalid" }; }
    const sig = headers.get("x-iyz-signature-v3") ?? "";
    const data = p.token
      ? `${secret}${p.iyziEventType}${p.iyziPaymentId}${p.token}${p.paymentConversationId}${p.status}`
      : `${secret}${p.iyziEventType}${p.paymentId}${p.paymentConversationId}${p.status}`;
    const valid = !!secret && !!sig && safeEqual(hmacSha256(secret, data, "hex"), sig);
    return { valid, eventKey: `${p.iyziEventType}:${p.iyziPaymentId ?? p.paymentId}:${p.status}:${p.iyziEventTime ?? ""}`, token: p.token, conversationId: p.paymentConversationId, status: p.status };
  },
};

// ── PayTR (iFrame API) ──
export const paytrProvider: PaymentProvider = {
  name: "paytr",
  mode: () => (cfg("PAYTR_TEST_MODE") === "0" ? "live" : "sandbox"),
  configured: () => !!cfg("PAYTR_MERCHANT_ID") && !!cfg("PAYTR_MERCHANT_KEY") && !!cfg("PAYTR_MERCHANT_SALT"),
  async init(input) {
    if (!this.configured()) return { ok: false, error: "PayTR API bilgileri tanımlı değil" };
    const id = cfg("PAYTR_MERCHANT_ID")!, key = cfg("PAYTR_MERCHANT_KEY")!, salt = cfg("PAYTR_MERCHANT_SALT")!;
    const testMode = this.mode() === "live" ? "0" : "1";
    const basket = Buffer.from(JSON.stringify(input.items.map((i) => [i.name, toDecimalString(i.amountKurus), 1]))).toString("base64");
    // PayTR merchant_oid yalnızca harf/rakam kabul eder; conversationId bu biçimde üretilir (payments.ts)
    const merchantOid = input.conversationId;
    const payment_amount = String(input.amountKurus);
    const hashStr = `${id}${input.buyer.ip}${merchantOid}${input.buyer.email}${payment_amount}${basket}0` + `0TL${testMode}`;
    const token = hmacSha256(key, hashStr + salt, "base64");
    const form = new URLSearchParams({
      merchant_id: id, user_ip: input.buyer.ip, merchant_oid: merchantOid, email: input.buyer.email, payment_amount,
      paytr_token: token, user_basket: basket, debug_on: testMode, no_installment: "0", max_installment: "0",
      user_name: input.buyer.name, user_address: input.buyer.address, user_phone: input.buyer.phone,
      merchant_ok_url: input.callbackUrl, merchant_fail_url: input.callbackUrl, timeout_limit: "30", currency: "TL", test_mode: testMode,
    });
    const res = await fetch("https://www.paytr.com/odeme/api/get-token", { method: "POST", body: form, cache: "no-store" });
    const r = (await res.json()) as { status: string; token?: string; reason?: string };
    if (r.status !== "success" || !r.token) return { ok: false, error: r.reason ?? "PayTR token alınamadı" };
    return { ok: true, mode: this.mode(), token: r.token, redirectUrl: `https://www.paytr.com/odeme/guvenli/${r.token}` };
  },
  async retrieve() { return { ok: false, status: "PENDING", error: "PayTR sonucu yalnızca bildirim (callback) ile kesinleşir" }; },
  verifyWebhook(_headers, body) {
    const p = Object.fromEntries(new URLSearchParams(body));
    const key = cfg("PAYTR_MERCHANT_KEY") ?? "", salt = cfg("PAYTR_MERCHANT_SALT") ?? "";
    const expected = hmacSha256(key, `${p.merchant_oid}${salt}${p.status}${p.total_amount}`, "base64");
    const valid = !!key && !!p.hash && safeEqual(expected, p.hash);
    // Belge: dev.paytr.com/iframe-api/iframe-api-2-adim — tekrar bildirimler beklenir; aynı merchant_oid+status bir kez işlenir.
    // payment_amount (yalnızca başarıda) sipariş tutarıyla karşılaştırılır; total_amount taksit farkıyla büyük olabilir.
    return {
      valid, eventKey: `${p.merchant_oid}:${p.status}`, conversationId: p.merchant_oid, status: p.status === "success" ? "SUCCESS" : "FAILURE",
      paidKurus: p.status === "success" && p.payment_amount ? Number(p.payment_amount) : undefined,
      reason: p.status === "success" ? undefined : `${p.failed_reason_code ?? ""} ${p.failed_reason_msg ?? ""}`.trim() || undefined,
    };
  },
};

export function paymentProvider(name: string): PaymentProvider {
  if (name === "iyzico") return iyzicoProvider;
  if (name === "paytr") return paytrProvider;
  return mockProvider;
}

// ── PayTR İade API ──
// Belge: dev.paytr.com/iade-api — POST https://www.paytr.com/odeme/iade
// paytr_token = base64(HMAC-SHA256(merchant_key, merchant_id + merchant_oid + return_amount + merchant_salt)); return_amount "10.25" biçiminde.
export type PaytrRefundResult = { outcome: "success" | "failed" | "unknown"; message: string; isTest?: boolean; raw?: unknown };

export function paytrRefundPayload(id: string, key: string, salt: string, merchantOid: string, amountKurus: number, referenceNo: string) {
  const return_amount = toDecimalString(amountKurus);
  const paytr_token = hmacSha256(key, `${id}${merchantOid}${return_amount}${salt}`, "base64");
  return new URLSearchParams({ merchant_id: id, merchant_oid: merchantOid, return_amount, paytr_token, reference_no: referenceNo.replace(/[^A-Za-z0-9]/g, "").slice(0, 64) });
}

/**
 * Tek seferlik iade çağrısı. Ağ hatası / anlaşılmayan yanıt "unknown" döner: bu durumda OTOMATİK TEKRAR YAPILMAZ,
 * mükerrer iadeyi önlemek için personel PayTR panelinden kontrol edip sonucu işaretler.
 */
export async function paytrRefund(merchantOid: string, amountKurus: number, referenceNo: string): Promise<PaytrRefundResult> {
  const id = cfg("PAYTR_MERCHANT_ID"), key = cfg("PAYTR_MERCHANT_KEY"), salt = cfg("PAYTR_MERCHANT_SALT");
  if (!id || !key || !salt) return { outcome: "failed", message: "PayTR API bilgileri tanımlı değil (Yetkiler ve ayarlar → Entegrasyon bilgileri)" };
  const form = paytrRefundPayload(id, key, salt, merchantOid, amountKurus, referenceNo);
  let res: Response;
  try {
    res = await fetch("https://www.paytr.com/odeme/iade", { method: "POST", body: form, cache: "no-store", signal: AbortSignal.timeout(25000) });
  } catch (e) {
    return { outcome: "unknown", message: `PayTR'ye ulaşılamadı (${e instanceof Error ? e.message : "ağ hatası"}). İadenin yapılıp yapılmadığını PayTR panelinden kontrol edin.` };
  }
  let r: { status?: string; is_test?: string | number; err_no?: string; err_msg?: string; return_amount?: string } = {};
  try { r = await res.json(); } catch { return { outcome: "unknown", message: `PayTR yanıtı okunamadı (HTTP ${res.status}). PayTR panelinden kontrol edin.` }; }
  if (r.status === "success") return { outcome: "success", message: `PayTR iadesi başarılı${String(r.is_test) === "1" ? " (TEST)" : ""}`, isTest: String(r.is_test) === "1", raw: r };
  if (r.status === "failed") return { outcome: "failed", message: "PayTR bu sipariş numarasıyla bir işlem bulamadı", raw: r };
  if (r.status === "error") return { outcome: "failed", message: `PayTR hatası${r.err_no ? ` ${r.err_no}` : ""}: ${r.err_msg ?? "bilinmeyen hata"}`, raw: r };
  return { outcome: "unknown", message: "PayTR'den beklenmeyen yanıt geldi. PayTR panelinden kontrol edin.", raw: r };
}
