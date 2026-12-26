import "server-only";
import { UserError } from "../errors";
import { cookies } from "next/headers";
import { db } from "../db";
import { randomToken, sha256 } from "../crypto";
import { appEnv } from "../env";
import { getCustomer } from "../session";
import { getSetting } from "../settings";
import { priceCart, type PricingCoupon } from "../commerce/pricing";
import { available, publishedWhere } from "./catalog";

const CART_COOKIE = "lv_cart";

async function cartToken(create: boolean): Promise<string | null> {
  const jar = await cookies();
  let t = jar.get(CART_COOKIE)?.value ?? null;
  if (!t && create) {
    t = randomToken();
    jar.set(CART_COOKIE, t, { httpOnly: true, sameSite: "lax", secure: appEnv() === "staging" || appEnv() === "production", path: "/", maxAge: 60 * 60 * 24 * 60 });
  }
  return t;
}

export async function getCart(create = false) {
  const t = await cartToken(create);
  if (!t) return null;
  const hash = sha256(t);
  const customer = await getCustomer();
  let cart = await db.cart.findUnique({ where: { tokenHash: hash } });
  if (!cart && create) cart = await db.cart.create({ data: { tokenHash: hash, customerId: customer?.id } });
  if (cart && customer && cart.customerId !== customer.id) cart = await db.cart.update({ where: { id: cart.id }, data: { customerId: customer.id } });
  return cart;
}

export class CartError extends UserError {}

export async function setCartItem(variantId: string, quantity: number, mode: "add" | "set") {
  const cart = (await getCart(true))!;
  const variant = await db.productVariant.findFirst({ where: { id: variantId, active: true, product: publishedWhere() } });
  if (!variant) throw new CartError("Ürün satışta değil");
  const existing = await db.cartItem.findUnique({ where: { cartId_variantId: { cartId: cart.id, variantId } } });
  const next = mode === "add" ? (existing?.quantity ?? 0) + quantity : quantity;
  if (next <= 0) {
    await db.cartItem.deleteMany({ where: { cartId: cart.id, variantId } });
    return;
  }
  const max = available(variant);
  if (max <= 0) throw new CartError("Bu ürün şu anda stokta yok");
  if (next > max) throw new CartError(`Bu üründen en fazla ${max} adet eklenebilir`);
  if (next > 20) throw new CartError("Tek siparişte en fazla 20 adet");
  await db.cartItem.upsert({ where: { cartId_variantId: { cartId: cart.id, variantId } }, create: { cartId: cart.id, variantId, quantity: next }, update: { quantity: next } });
}

export async function setCartCoupon(code: string | null) {
  const cart = (await getCart(true))!;
  await db.cart.update({ where: { id: cart.id }, data: { couponCode: code ? code.trim().toUpperCase() : null } });
}

export async function loadCoupon(code: string | null, customerId: string | null): Promise<{ coupon: PricingCoupon | null; error: string | null; id?: string }> {
  if (!code) return { coupon: null, error: null };
  const c = await db.coupon.findUnique({ where: { code } });
  const now = new Date();
  if (!c || !c.active) return { coupon: null, error: "Kupon bulunamadı" };
  if ((c.startsAt && c.startsAt > now) || (c.endsAt && c.endsAt < now)) return { coupon: null, error: "Kupon geçerlilik süresi dışında" };
  if (c.usageLimit != null && c.usedCount >= c.usageLimit) return { coupon: null, error: "Kupon kullanım limiti doldu" };
  if (customerId && c.perCustomer != null) {
    const used = await db.couponUsage.count({ where: { couponId: c.id, customerId, reversed: false } });
    if (used >= c.perCustomer) return { coupon: null, error: "Bu kuponu daha önce kullandınız" };
  }
  if (c.segments.length && customerId) {
    const cust = await db.customer.findUnique({ where: { id: customerId } });
    if (!cust?.segment || !c.segments.includes(cust.segment)) return { coupon: null, error: "Kupon bu hesap için geçerli değil" };
  }
  return {
    id: c.id, error: null,
    coupon: { code: c.code, kind: c.kind as PricingCoupon["kind"], value: c.value, minCartKurus: c.minCartKurus, maxDiscountKurus: c.maxDiscountKurus, productIds: c.productIds, categoryIds: c.categoryIds, stackable: c.stackable },
  };
}

/** Sepeti sunucudaki güncel fiyat/stok ile yeniden hesaplar. */
export async function cartView(opts: { loyaltyPoints?: number } = {}) {
  const cart = await getCart(false);
  const customer = await getCustomer();
  const shipping = await getSetting("shipping");
  const items = cart
    ? await db.cartItem.findMany({
        where: { cartId: cart.id },
        include: { variant: { include: { product: { include: { category: { select: { name: true } }, images: { orderBy: { sortOrder: "asc" }, take: 1, include: { media: true } } } } } } },
        orderBy: { id: "asc" },
      })
    : [];
  const warnings: string[] = [];
  const valid = items.filter((i) => {
    const p = i.variant.product;
    const live = i.variant.active && !p.archivedAt && (p.status === "PUBLISHED" || (p.status === "SCHEDULED" && p.publishAt && p.publishAt <= new Date()));
    if (!live) warnings.push(`${p.name} artık satışta değil ve sepetten çıkarıldı.`);
    return live;
  });
  const { coupon, error: couponError } = await loadCoupon(cart?.couponCode ?? null, customer?.id ?? null);
  const staff = customer ? await db.staffBenefit.findUnique({ where: { customerId: customer.id } }) : null;
  let staffRemaining: number | null = null;
  const staffActive = staff && staff.active && (!staff.validUntil || staff.validUntil > new Date());
  if (staffActive) {
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    // Yalnızca personel indirimi limite sayılır (kupon indirimi değil)
    const [used] = await db.$queryRaw<{ total: bigint | null }[]>`
      SELECT SUM(COALESCE(("pricingSnapshot"->>'staffDiscountKurus')::int, 0))::bigint AS total FROM "Order"
      WHERE "customerId" = ${customer!.id} AND "placedAt" >= ${monthStart} AND "status" NOT IN ('CANCELLED','PAYMENT_FAILED','PENDING_PAYMENT','REFUNDED')`;
    staffRemaining = staff!.monthlyLimitKurus - Number(used?.total ?? 0);
  }
  const loyaltySettings = await db.loyaltySettings.findUnique({ where: { id: 1 } });
  const loyaltyAcc = customer ? await db.loyaltyAccount.findUnique({ where: { customerId: customer.id } }) : null;

  const pricingInput: Parameters<typeof priceCart>[0] = {
    lines: valid.map((i) => ({
      variantId: i.variantId, productId: i.variant.productId, categoryId: i.variant.product.categoryId,
      name: i.variant.product.name, unitKurus: i.variant.salePriceKurus ?? i.variant.priceKurus,
      quantity: Math.min(i.quantity, available(i.variant)), taxRateBps: i.variant.product.taxRateBps,
    })).filter((l) => l.quantity > 0),
    shipping, coupon,
    staffDiscountBps: staffActive ? staff!.discountBps : null, staffRemainingKurus: staffRemaining,
    loyaltyPoints: opts.loyaltyPoints, loyalty: loyaltySettings?.enabled && loyaltyAcc ? { ...loyaltySettings, balance: loyaltyAcc.balance } : null,
  };
  const pricing = priceCart(pricingInput);
  // Bu sepette en fazla kaç puan kullanılabilir (bakiye ve sepet tavanı)
  const L = pricingInput.loyalty;
  const maxPricing = L && L.balance > 0 ? priceCart({ ...pricingInput, loyaltyPoints: L.balance }) : null;
  for (const i of valid) if (i.quantity > available(i.variant)) warnings.push(`${i.variant.product.name} için stok ${available(i.variant)} adede düştü.`);
  return {
    cartId: cart?.id ?? null,
    couponCode: cart?.couponCode ?? null,
    couponError: couponError ?? (cart?.couponCode && !pricing.appliedCoupon ? pricing.messages[0] ?? null : null),
    items: valid.map((i) => ({
      variantId: i.variantId, productId: i.variant.productId, slug: i.variant.product.slug, name: i.variant.product.name,
      variantName: i.variant.name, sku: i.variant.sku, category: i.variant.product.category?.name ?? null, image: i.variant.product.images[0]?.media.url ?? null,
      imageAlt: i.variant.product.images[0]?.alt ?? i.variant.product.name,
      unitKurus: i.variant.salePriceKurus ?? i.variant.priceKurus, listKurus: i.variant.salePriceKurus != null && i.variant.salePriceKurus < i.variant.priceKurus ? i.variant.priceKurus : null, quantity: Math.min(i.quantity, available(i.variant)), max: Math.min(20, available(i.variant)),
    })),
    pricing, warnings,
    freeShipping: freeShippingProgress(shipping.freeOverKurus, pricing),
    count: valid.reduce((a, i) => a + i.quantity, 0),
    loyaltyBalance: loyaltyAcc?.balance ?? 0,
    loyalty: L ? { balance: L.balance, pointValueKurus: L.pointValueKurus, maxRedeemBps: L.maxRedeemBps, maxUsablePoints: maxPricing?.loyaltyPointsUsed ?? 0 } : null,
  };
}

/** Ücretsiz kargo eşiğine kalan tutar (kupon/personel indirimi düşülmüş ürün toplamı üzerinden; puan indirimi eşiği etkilemez). */
export function freeShippingProgress(thresholdKurus: number, p: { subtotalKurus: number; discountKurus: number; loyaltyKurus: number; shippingKurus: number }) {
  if (!thresholdKurus || thresholdKurus <= 0 || p.subtotalKurus <= 0) return null;
  const base = p.subtotalKurus - (p.discountKurus - (p.loyaltyKurus ?? 0));
  const remainingKurus = p.shippingKurus === 0 ? 0 : Math.max(0, thresholdKurus - base);
  return { thresholdKurus, remainingKurus, percent: remainingKurus === 0 ? 100 : Math.min(99, Math.round((base / thresholdKurus) * 100)) };
}

export type CartView = Awaited<ReturnType<typeof cartView>>;
