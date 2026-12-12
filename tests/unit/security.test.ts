import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, decrypt, encrypt, hashPassword, hmacSha256, safeEqual, totp, verifyPassword, verifyTotp } from "@/lib/crypto";
import { sanitizeSvg } from "@/lib/storage";
import { toCsv } from "@/lib/csv";
import { renderTemplate } from "@/lib/services/templates";
import { canTransition, ORDER_TRANSITIONS, PAYMENT_TRANSITIONS, SHIPMENT_TRANSITIONS } from "@/lib/commerce/state";

describe("şifre ve kripto", () => {
  it("scrypt ile hash'ler ve doğrular", async () => {
    const h = await hashPassword("GuvenliSifre2026");
    expect(h).not.toContain("GuvenliSifre2026");
    expect(await verifyPassword("GuvenliSifre2026", h)).toBe(true);
    expect(await verifyPassword("yanlis", h)).toBe(false);
  });
  it("AES-GCM şifreleme geri çözülür ve kurcalanınca reddeder", () => {
    const c = encrypt("JBSWY3DPEHPK3PXP");
    expect(decrypt(c)).toBe("JBSWY3DPEHPK3PXP");
    expect(() => decrypt(c.slice(0, -2) + (c.endsWith("A") ? "BB" : "AA"))).toThrow();
  });
  it("TOTP RFC 6238 test vektörü (SHA1, 8 hane yerine son 6)", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(base32Decode(secret).toString()).toBe("12345678901234567890");
    expect(totp(secret, 59_000)).toBe("287082");
    expect(verifyTotp(secret, totp(secret, Date.now()))).toBe(true);
    expect(verifyTotp(secret, "000000", 59_000)).toBe(false);
  });
  it("sabit zamanlı karşılaştırma ve HMAC", () => {
    expect(safeEqual("abc", "abc")).toBe(true);
    expect(safeEqual("abc", "abd")).toBe(false);
    expect(hmacSha256("key", "The quick brown fox jumps over the lazy dog")).toBe("f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8");
  });
});

describe("SVG temizleme", () => {
  it("script, olay işleyicileri ve dış bağlantıları kaldırır", () => {
    const dirty = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script><a href="javascript:alert(1)"><rect width="10" height="10" onclick="x()"/></a><foreignObject><div>x</div></foreignObject><use href="https://evil.com/x.svg#a"/></svg>`;
    const clean = sanitizeSvg(dirty);
    expect(clean).not.toMatch(/script|onload|onclick|javascript:|foreignObject|evil\.com/i);
    expect(clean).toContain("<rect");
  });
});

describe("CSV", () => {
  it("formül enjeksiyonunu etkisizleştirir ve ; ile ayırır", () => {
    const csv = toCsv(["a", "b"], [["=HYPERLINK(\"x\")", "Güzel; mum"]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain('"Güzel; mum"');
  });
});

describe("şablonlar", () => {
  it("yalnızca izinli değişkenleri doldurur, HTML kaçışı yapar", () => {
    expect(renderTemplate("Merhaba {{ad}} {{gizli}}", { ad: "Ayşe" })).toBe("Merhaba Ayşe ");
    expect(renderTemplate("{{ad}}", { ad: "<b>x</b>" }, { html: true })).toBe("&lt;b&gt;x&lt;/b&gt;");
  });
});

describe("durum makineleri", () => {
  it("geçersiz sipariş/ödeme/kargo geçişlerini reddeder", () => {
    expect(canTransition(ORDER_TRANSITIONS, "PENDING_PAYMENT", "SHIPPED")).toBe(false);
    expect(canTransition(ORDER_TRANSITIONS, "PAID", "PREPARING")).toBe(true);
    expect(canTransition(ORDER_TRANSITIONS, "DELIVERED", "PENDING_PAYMENT")).toBe(false);
    expect(canTransition(PAYMENT_TRANSITIONS, "SUCCEEDED", "PENDING_3DS")).toBe(false);
    expect(canTransition(SHIPMENT_TRANSITIONS, "DELIVERED", "IN_TRANSIT")).toBe(false);
  });
});
