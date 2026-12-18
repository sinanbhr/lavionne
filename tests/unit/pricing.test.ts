import { describe, expect, it } from "vitest";
import { priceCart, type PricingInput } from "@/lib/commerce/pricing";

const line = (over: Partial<PricingInput["lines"][number]> = {}) => ({ variantId: "v1", productId: "p1", categoryId: "c1", name: "Mum", unitKurus: 69000, quantity: 1, taxRateBps: 2000, ...over });
const shipping = { flatKurus: 7900, freeOverKurus: 150000 };

describe("fiyatlandırma", () => {
  it("kargo eşiğin altında ücretli, üstünde ücretsiz", () => {
    expect(priceCart({ lines: [line()], shipping }).shippingKurus).toBe(7900);
    expect(priceCart({ lines: [line({ quantity: 3 })], shipping }).shippingKurus).toBe(0);
  });
  it("toplam = ara toplam - indirim - puan + kargo; KDV satırların toplamı", () => {
    const r = priceCart({ lines: [line(), line({ variantId: "v2", unitKurus: 119000 })], shipping });
    expect(r.subtotalKurus).toBe(188000);
    expect(r.totalKurus).toBe(188000);
    expect(r.taxKurus).toBe(r.lines.reduce((a, l) => a + l.taxKurus, 0) + 0);
  });
  it("yüzde kupon, minimum sepet ve tavan", () => {
    const coupon = { code: "X", kind: "PERCENT" as const, value: 1000, minCartKurus: 50000, maxDiscountKurus: 5000, productIds: [], categoryIds: [], stackable: false };
    const r = priceCart({ lines: [line({ quantity: 2 })], shipping, coupon });
    expect(r.couponDiscountKurus).toBe(5000);
    expect(r.appliedCoupon).toBe("X");
    const low = priceCart({ lines: [line({ unitKurus: 10000 })], shipping, coupon });
    expect(low.couponDiscountKurus).toBe(0);
    expect(low.appliedCoupon).toBeNull();
  });
  it("kategori kısıtlı kupon yalnızca uygun satıra uygulanır", () => {
    const coupon = { code: "K", kind: "AMOUNT" as const, value: 10000, minCartKurus: 0, maxDiscountKurus: null, productIds: [], categoryIds: ["c2"], stackable: false };
    const r = priceCart({ lines: [line(), line({ variantId: "v2", categoryId: "c2", unitKurus: 50000 })], shipping, coupon });
    expect(r.lines[0]!.discountKurus).toBe(0);
    expect(r.lines[1]!.discountKurus).toBe(10000);
  });
  it("ücretsiz kargo kuponu", () => {
    const coupon = { code: "KARGO", kind: "FREE_SHIPPING" as const, value: 0, minCartKurus: 0, maxDiscountKurus: null, productIds: [], categoryIds: [], stackable: false };
    expect(priceCart({ lines: [line()], shipping, coupon }).shippingKurus).toBe(0);
  });
  it("personel indirimi birleştirilemeyen kuponla birlikte uygulanmaz ve aylık limitle sınırlıdır", () => {
    const coupon = { code: "X", kind: "PERCENT" as const, value: 1000, minCartKurus: 0, maxDiscountKurus: null, productIds: [], categoryIds: [], stackable: false };
    const both = priceCart({ lines: [line()], shipping, coupon, staffDiscountBps: 2000, staffRemainingKurus: 100000 });
    expect(both.couponDiscountKurus > 0 && both.staffDiscountKurus > 0).toBe(false);
    const limited = priceCart({ lines: [line()], shipping, staffDiscountBps: 5000, staffRemainingKurus: 1000 });
    expect(limited.staffDiscountKurus).toBe(1000);
  });
  it("puan kullanımı sepetin üst sınırını ve bakiyeyi aşamaz", () => {
    const r = priceCart({ lines: [line()], shipping, loyaltyPoints: 999999, loyalty: { pointValueKurus: 1, maxRedeemBps: 2000, balance: 5000 } });
    expect(r.loyaltyKurus).toBe(5000);
    const capped = priceCart({ lines: [line()], shipping, loyaltyPoints: 999999, loyalty: { pointValueKurus: 1, maxRedeemBps: 1000, balance: 999999 } });
    expect(capped.loyaltyKurus).toBe(6900);
  });
  it("indirim dağıtımında kuruş kaybı olmaz", () => {
    const coupon = { code: "A", kind: "AMOUNT" as const, value: 1001, minCartKurus: 0, maxDiscountKurus: null, productIds: [], categoryIds: [], stackable: false };
    const r = priceCart({ lines: [line(), line({ variantId: "v2" }), line({ variantId: "v3" })], shipping, coupon });
    expect(r.lines.reduce((a, l) => a + l.discountKurus, 0)).toBe(1001);
  });
});
