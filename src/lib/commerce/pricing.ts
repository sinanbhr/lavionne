/**
 * Fiyatlandırma motoru — saf fonksiyon, sunucuda çalışır, deterministik ve denetlenebilir.
 * Tüm fiyatlar KDV dahil kuruş. İndirimler varsayılan olarak birleştirilmez.
 */
import { taxFromGross } from "../money";

export type PricingLine = {
  variantId: string; productId: string; categoryId: string | null;
  name: string; unitKurus: number; quantity: number; taxRateBps: number;
};

export type PricingCoupon = {
  code: string; kind: "PERCENT" | "AMOUNT" | "FREE_SHIPPING"; value: number;
  minCartKurus: number; maxDiscountKurus: number | null;
  productIds: string[]; categoryIds: string[]; stackable: boolean;
};

export type PricingInput = {
  lines: PricingLine[];
  shipping: { flatKurus: number; freeOverKurus: number };
  coupon?: PricingCoupon | null;
  staffDiscountBps?: number | null;
  staffRemainingKurus?: number | null;
  loyaltyPoints?: number; // kullanılmak istenen puan
  loyalty?: { pointValueKurus: number; maxRedeemBps: number; balance: number } | null;
};

export type PricedLine = PricingLine & { grossKurus: number; discountKurus: number; netKurus: number; taxKurus: number };

export type PricingResult = {
  lines: PricedLine[];
  subtotalKurus: number;
  couponDiscountKurus: number;
  staffDiscountKurus: number;
  discountKurus: number;
  loyaltyPointsUsed: number;
  loyaltyKurus: number;
  shippingKurus: number;
  taxKurus: number;
  totalKurus: number;
  appliedCoupon: string | null;
  messages: string[];
};

function allocate(lines: { grossKurus: number; eligible: boolean }[], amount: number): number[] {
  const base = lines.reduce((a, l) => a + (l.eligible ? l.grossKurus : 0), 0);
  if (base <= 0 || amount <= 0) return lines.map(() => 0);
  const out = lines.map((l) => (l.eligible ? Math.floor((amount * l.grossKurus) / base) : 0));
  let rest = amount - out.reduce((a, b) => a + b, 0);
  for (let i = 0; rest > 0 && i < out.length; i++) if (lines[i]!.eligible) { out[i]! += 1; rest--; }
  return out;
}

export function priceCart(input: PricingInput): PricingResult {
  const messages: string[] = [];
  const lines = input.lines.map((l) => ({ ...l, grossKurus: l.unitKurus * l.quantity }));
  const subtotal = lines.reduce((a, l) => a + l.grossKurus, 0);

  let couponDiscount = 0;
  let freeShipping = false;
  let appliedCoupon: string | null = null;
  let couponAlloc = lines.map(() => 0);

  const c = input.coupon;
  const hasStaff = !!input.staffDiscountBps && input.staffDiscountBps > 0;
  if (c) {
    if (hasStaff && !c.stackable) {
      messages.push("Bu kupon personel indirimiyle birleştirilemez.");
    } else if (subtotal < c.minCartKurus) {
      messages.push("Kupon için minimum sepet tutarı karşılanmadı.");
    } else {
      const scoped = c.productIds.length > 0 || c.categoryIds.length > 0;
      const eligible = lines.map((l) => !scoped || c.productIds.includes(l.productId) || (!!l.categoryId && c.categoryIds.includes(l.categoryId)));
      const eligibleBase = lines.reduce((a, l, i) => a + (eligible[i] ? l.grossKurus : 0), 0);
      if (eligibleBase === 0) messages.push("Kupon sepetteki ürünler için geçerli değil.");
      else {
        appliedCoupon = c.code;
        if (c.kind === "FREE_SHIPPING") freeShipping = true;
        else {
          couponDiscount = c.kind === "PERCENT" ? Math.floor((eligibleBase * c.value) / 10000) : Math.min(c.value, eligibleBase);
          if (c.maxDiscountKurus != null) couponDiscount = Math.min(couponDiscount, c.maxDiscountKurus);
          couponAlloc = allocate(lines.map((l, i) => ({ grossKurus: l.grossKurus, eligible: eligible[i]! })), couponDiscount);
        }
      }
    }
  }

  let staffDiscount = 0;
  let staffAlloc = lines.map(() => 0);
  if (hasStaff) {
    const afterCoupon = subtotal - couponDiscount;
    staffDiscount = Math.floor((afterCoupon * input.staffDiscountBps!) / 10000);
    if (input.staffRemainingKurus != null) staffDiscount = Math.min(staffDiscount, Math.max(0, input.staffRemainingKurus));
    staffAlloc = allocate(lines.map((l, i) => ({ grossKurus: l.grossKurus - couponAlloc[i]!, eligible: true })), staffDiscount);
  }

  // Sadakat puanı: indirimlerden sonra, sepetin en fazla maxRedeemBps kadarı
  let loyaltyKurus = 0;
  let loyaltyPointsUsed = 0;
  const L = input.loyalty;
  if (L && input.loyaltyPoints && input.loyaltyPoints > 0) {
    const base = subtotal - couponDiscount - staffDiscount;
    const cap = Math.floor((base * L.maxRedeemBps) / 10000);
    const wanted = Math.min(input.loyaltyPoints, L.balance);
    loyaltyKurus = Math.min(wanted * L.pointValueKurus, cap);
    loyaltyPointsUsed = Math.floor(loyaltyKurus / L.pointValueKurus);
    loyaltyKurus = loyaltyPointsUsed * L.pointValueKurus;
  }
  const loyaltyAlloc = allocate(lines.map((l, i) => ({ grossKurus: l.grossKurus - couponAlloc[i]! - staffAlloc[i]!, eligible: true })), loyaltyKurus);

  const priced: PricedLine[] = lines.map((l, i) => {
    const discountKurus = couponAlloc[i]! + staffAlloc[i]! + loyaltyAlloc[i]!;
    const netKurus = l.grossKurus - discountKurus;
    return { ...l, discountKurus, netKurus, taxKurus: taxFromGross(netKurus, l.taxRateBps) };
  });

  const merchandise = priced.reduce((a, l) => a + l.netKurus, 0);
  const qualifiesFree = subtotal - couponDiscount - staffDiscount >= input.shipping.freeOverKurus;
  const shippingKurus = lines.length === 0 || freeShipping || qualifiesFree ? 0 : input.shipping.flatKurus;
  // Kargo KDV'si: varsayılan %20 (mali müşavir onayı ile panelden değişir)
  const shippingTax = taxFromGross(shippingKurus, 2000);
  const taxKurus = priced.reduce((a, l) => a + l.taxKurus, 0) + shippingTax;

  return {
    lines: priced,
    subtotalKurus: subtotal,
    couponDiscountKurus: couponDiscount,
    staffDiscountKurus: staffDiscount,
    discountKurus: couponDiscount + staffDiscount,
    loyaltyPointsUsed, loyaltyKurus,
    shippingKurus, taxKurus,
    totalKurus: merchandise + shippingKurus,
    appliedCoupon, messages,
  };
}
