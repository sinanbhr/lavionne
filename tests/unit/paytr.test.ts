import { afterEach, describe, expect, it, vi } from "vitest";
import { createHmac } from "node:crypto";
import { paytrProvider } from "@/lib/integrations/payment";

/** Formüller: dev.paytr.com/en/iframe-api/iframe-api-1-adim ve -2-adim (base64(HMAC-SHA256(merchant_key, ...))). */
const KEY = "testkey", SALT = "testsalt", ID = "123456";
const b64 = (s: string) => createHmac("sha256", KEY).update(s).digest("base64");

describe("PayTR", () => {
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it("bildirim hash'ini belgeye göre doğrular ve ödenen tutarı döndürür", () => {
    vi.stubEnv("PAYTR_MERCHANT_KEY", KEY); vi.stubEnv("PAYTR_MERCHANT_SALT", SALT);
    const f = { merchant_oid: "LV100001Pabc", status: "success", total_amount: "76900", payment_amount: "76900" };
    const body = new URLSearchParams({ ...f, hash: b64(f.merchant_oid + SALT + f.status + f.total_amount) }).toString();
    const v = paytrProvider.verifyWebhook(new Headers(), body);
    expect(v.valid).toBe(true);
    expect(v.status).toBe("SUCCESS");
    expect(v.paidKurus).toBe(76900);
    expect(v.conversationId).toBe("LV100001Pabc");
    const forged = new URLSearchParams({ ...f, total_amount: "100", hash: b64(f.merchant_oid + SALT + f.status + f.total_amount) }).toString();
    expect(paytrProvider.verifyWebhook(new Headers(), forged).valid).toBe(false);
  });

  it("token isteğini belgedeki alan sırası ve kuruş tutarıyla imzalar", async () => {
    vi.stubEnv("PAYTR_MERCHANT_ID", ID); vi.stubEnv("PAYTR_MERCHANT_KEY", KEY); vi.stubEnv("PAYTR_MERCHANT_SALT", SALT); vi.stubEnv("PAYTR_TEST_MODE", "1");
    let sent: URLSearchParams | null = null;
    vi.stubGlobal("fetch", async (_u: string, init: { body: URLSearchParams }) => { sent = init.body; return { json: async () => ({ status: "success", token: "tok" }) }; });
    const r = await paytrProvider.init({ orderNumber: "LV-100001", conversationId: "LV100001Pabc", amountKurus: 76900, buyer: { id: "c", name: "Ayşe", email: "a@b.co", phone: "05320000000", ip: "1.2.3.4", address: "Moda", city: "İstanbul" }, items: [{ id: "S", name: "Mum", category: "D", amountKurus: 69000 }, { id: "KARGO", name: "Kargo", category: "K", amountKurus: 7900 }], callbackUrl: "https://x/odeme/sonuc" });
    expect(r.ok).toBe(true);
    const p = sent!;
    expect(p.get("payment_amount")).toBe("76900");
    expect(JSON.parse(Buffer.from(p.get("user_basket")!, "base64").toString())).toEqual([["Mum", "690.00", 1], ["Kargo", "79.00", 1]]);
    const hashStr = ID + "1.2.3.4" + "LV100001Pabc" + "a@b.co" + "76900" + p.get("user_basket") + p.get("no_installment") + p.get("max_installment") + p.get("currency") + p.get("test_mode");
    expect(p.get("paytr_token")).toBe(b64(hashStr + SALT));
    expect(p.get("merchant_oid")).toMatch(/^[A-Za-z0-9]+$/);
  });
});
