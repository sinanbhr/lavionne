import { describe, expect, it } from "vitest";
import { freeShippingProgress } from "@/lib/services/cart";

describe("ücretsiz kargo eşiği", () => {
  const p = (subtotalKurus: number, shippingKurus: number, discountKurus = 0, loyaltyKurus = 0) => ({ subtotalKurus, shippingKurus, discountKurus, loyaltyKurus });
  it("kalan tutarı hesaplar", () => expect(freeShippingProgress(150000, p(100000, 7900))).toEqual({ thresholdKurus: 150000, remainingKurus: 50000, percent: 67 }));
  it("kupon indirimi eşiği etkiler, puan etkilemez", () => {
    expect(freeShippingProgress(150000, p(150000, 7900, 10000))?.remainingKurus).toBe(10000);
    expect(freeShippingProgress(150000, p(150000, 0, 5000, 5000))?.remainingKurus).toBe(0);
  });
  it("kargo ücretsizse tamamlandı", () => expect(freeShippingProgress(150000, p(160000, 0))?.percent).toBe(100));
  it("boş sepet veya eşik yoksa gösterilmez", () => {
    expect(freeShippingProgress(150000, p(0, 0))).toBeNull();
    expect(freeShippingProgress(0, p(1000, 7900))).toBeNull();
  });
});
