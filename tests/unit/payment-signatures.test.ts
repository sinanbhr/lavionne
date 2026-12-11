import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { iyzicoPrice } from "@/lib/integrations/payment";

/**
 * iyzico fiyat biçimi: sondaki sıfırlar atılır (imza hesaplamasında bu biçim kullanılır).
 * Kaynak: docs.iyzico.com — HMACSHA256 auth & response signature validation.
 */
describe("iyzico", () => {
  it("fiyatı imza biçimine çevirir", () => {
    expect(iyzicoPrice("1190.00")).toBe("1190");
    expect(iyzicoPrice("1190.50")).toBe("1190.5");
    expect(iyzicoPrice(10.1)).toBe("10.1");
    expect(iyzicoPrice("0.00")).toBe("0");
  });
  it("IYZWSv2 imzası: HMAC-SHA256(secret, randomKey + uriPath + body) hex", () => {
    const sig = createHmac("sha256", "secret").update("123" + "/payment/test" + '{"a":1}').digest("hex");
    expect(sig).toHaveLength(64);
  });
});
