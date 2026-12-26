import { UserError } from "../errors";
import { Prisma, type OrderStatus } from "@prisma/client";
import { db } from "../db";
import { enqueue } from "../jobs";
import { audit } from "../audit";
import { formatTRY } from "../money";
import { siteUrl } from "../env";
import { getSetting } from "../settings";
import { canTransition, ORDER_TRANSITIONS, ORDER_LABELS } from "../commerce/state";
import { queueMessage } from "./notify";
import { cfg, loadSecrets } from "../secrets";
import { channelOf, type Attribution } from "../attribution";
import type { CartView } from "./cart";

type Tx = Prisma.TransactionClient;

export class OrderError extends UserError {}

export type BillingInput =
  | { type: "INDIVIDUAL"; fullName: string; tckn?: string; address: string; city: string; district: string }
  | { type: "CORPORATE"; companyName: string; taxOffice: string; vkn: string; address: string; city: string; district: string };

export type ShippingAddressInput = { fullName: string; phone: string; city: string; district: string; line: string; postalCode?: string };

export async function nextOrderNumber(tx: Tx): Promise<string> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "OrderCounter" ("id","value") VALUES (1, 100001)
    ON CONFLICT ("id") DO UPDATE SET "value" = "OrderCounter"."value" + 1 RETURNING "value"`;
  return `LV-${rows[0]!.value}`;
}

/**
 * Siparişi oluşturur ve stoğu rezerve eder. Fiyat/stok sunucuda yeniden doğrulanmış `cart` görünümünden gelir.
 * Aynı idempotencyKey ile tekrar çağrılırsa mevcut sipariş döner.
 */
export async function createOrderFromCart(input: {
  customerId: string; cart: CartView; idempotencyKey: string;
  shippingAddress: ShippingAddressInput; billing: BillingInput; consentVersions: Record<string, string>; note?: string; isTest: boolean; couponId?: string;
  attribution?: Attribution | null; gaClientId?: string | null;
}) {
  const existing = await db.order.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (existing) return existing;
  const { pricing } = input.cart;
  if (!pricing.lines.length) throw new OrderError("Sepetiniz boş");
  const { reservationMinutes } = await getSetting("checkout");

  return db.$transaction(async (tx) => {
    const customer = await tx.customer.findUniqueOrThrow({ where: { id: input.customerId } });
    if (!customer.emailVerifiedAt) throw new OrderError("Sipariş için e-posta adresinizi doğrulayın");
    if (customer.status !== "ACTIVE") throw new OrderError("Hesabınız şu anda yeni sipariş oluşturmaya kapalı. Lütfen bizimle iletişime geçin.");

    // Satırları kilitle (yarış koşulunu önlemek için FOR UPDATE)
    const ids = pricing.lines.map((l) => l.variantId);
    const locked = await tx.$queryRaw<{ id: string; stock: number; reserved: number; sku: string; name: string }[]>`
      SELECT "id","stock","reserved","sku","name" FROM "ProductVariant" WHERE "id" IN (${Prisma.join(ids)}) ORDER BY "id" FOR UPDATE`;
    for (const l of pricing.lines) {
      const v = locked.find((x) => x.id === l.variantId);
      if (!v || v.stock - v.reserved < l.quantity) throw new OrderError(`${l.name} için yeterli stok kalmadı`);
    }
    // Kupon limiti: kupon satırı kilitlenir; onaylı kullanımlar + ödeme bekleyen siparişler limite sayılır (yarış koşulu önlenir)
    if (pricing.appliedCoupon) {
      const [cp] = await tx.$queryRaw<{ id: string; usageLimit: number | null; perCustomer: number | null; active: boolean }[]>`
        SELECT "id","usageLimit","perCustomer","active" FROM "Coupon" WHERE "code"=${pricing.appliedCoupon} FOR UPDATE`;
      if (!cp || !cp.active) throw new OrderError("Kupon artık geçerli değil");
      const pendingWhere = { couponCode: pricing.appliedCoupon, status: "PENDING_PAYMENT" as const };
      if (cp.usageLimit != null) {
        const [used, pending] = await Promise.all([tx.couponUsage.count({ where: { couponId: cp.id, reversed: false } }), tx.order.count({ where: pendingWhere })]);
        if (used + pending >= cp.usageLimit) throw new OrderError("Kupon kullanım limiti doldu");
      }
      if (cp.perCustomer != null) {
        const [used, pending] = await Promise.all([tx.couponUsage.count({ where: { couponId: cp.id, customerId: input.customerId, reversed: false } }), tx.order.count({ where: { ...pendingWhere, customerId: input.customerId } })]);
        if (used + pending >= cp.perCustomer) throw new OrderError("Bu kuponu daha önce kullandınız");
      }
    }
    const number = await nextOrderNumber(tx);
    const variants = await tx.productVariant.findMany({ where: { id: { in: ids } }, include: { product: { include: { images: { orderBy: { sortOrder: "asc" }, take: 1, include: { media: true } } } } } });
    const order = await tx.order.create({
      data: {
        number, customerId: input.customerId, idempotencyKey: input.idempotencyKey,
        subtotalKurus: pricing.subtotalKurus, discountKurus: pricing.discountKurus, loyaltyKurus: pricing.loyaltyKurus,
        shippingKurus: pricing.shippingKurus, taxKurus: pricing.taxKurus, totalKurus: pricing.totalKurus,
        couponCode: pricing.appliedCoupon, shippingAddress: input.shippingAddress, billing: input.billing,
        invoiceType: input.billing.type, pricingSnapshot: JSON.parse(JSON.stringify(pricing)), consentVersions: input.consentVersions,
        note: input.note, isTest: input.isTest, isDemo: customer.isDemo,
        trafficSource: input.attribution?.source ?? null, trafficMedium: input.attribution?.medium ?? null,
        trafficCampaign: input.attribution?.campaign ?? null, trafficChannel: channelOf(input.attribution),
        attribution: input.attribution ? (input.attribution as Prisma.InputJsonValue) : undefined,
        gclid: input.attribution?.gclid ?? null, gaClientId: input.gaClientId ?? null,
        items: {
          create: pricing.lines.map((l) => {
            const v = variants.find((x) => x.id === l.variantId)!;
            return {
              productId: l.productId, variantId: l.variantId, productName: l.name, variantName: v.name, sku: v.sku,
              imageUrl: v.product.images[0]?.media.url ?? null, unitPriceKurus: l.unitKurus, quantity: l.quantity,
              discountKurus: l.discountKurus, taxRateBps: l.taxRateBps, taxKurus: l.taxKurus, lineTotalKurus: l.netKurus,
              unitCostKurus: v.costKurus ?? null,
            };
          }),
        },
        events: { create: { kind: "status", to: "PENDING_PAYMENT", message: "Sipariş oluşturuldu, ödeme bekleniyor", actor: "customer" } },
      },
    });
    const expiresAt = new Date(Date.now() + reservationMinutes * 60_000);
    for (const l of pricing.lines) {
      await tx.productVariant.update({ where: { id: l.variantId }, data: { reserved: { increment: l.quantity } } });
      await tx.stockReservation.create({ data: { variantId: l.variantId, orderId: order.id, quantity: l.quantity, expiresAt } });
      await tx.stockMovement.create({ data: { variantId: l.variantId, type: "RESERVATION", quantity: 0, reason: `Rezervasyon ${l.quantity} adet`, orderId: order.id } });
    }
    if (pricing.loyaltyPointsUsed > 0) {
      const acc = await tx.loyaltyAccount.findUniqueOrThrow({ where: { customerId: input.customerId } });
      if (acc.balance < pricing.loyaltyPointsUsed) throw new OrderError("Sadakat puanı bakiyesi yetersiz");
      await tx.loyaltyAccount.update({ where: { id: acc.id }, data: { balance: { decrement: pricing.loyaltyPointsUsed } } });
      await tx.loyaltyTransaction.create({ data: { accountId: acc.id, points: -pricing.loyaltyPointsUsed, kind: "REDEEM", orderId: order.id } });
    }
    await enqueue("reservation.expire", { orderId: order.id }, { runAt: expiresAt, dedupeKey: `resexp:${order.id}` }, tx);
    return order;
  }, { isolationLevel: "ReadCommitted", timeout: 15000 });
}

/**
 * Ödeme onayı — yalnızca doğrulanmış sağlayıcı sonucu veya imzalı webhook ile çağrılır.
 * İdempotent: tekrar çağrılırsa stok/puan/fatura çoğaltmaz.
 */
export async function confirmPayment(paymentId: string, info: { providerPayId?: string; paidKurus?: number; raw?: unknown; actor: string }) {
  return db.$transaction(async (tx) => {
    const [locked] = await tx.$queryRaw<{ id: string; status: string }[]>`SELECT "id","status" FROM "Payment" WHERE "id"=${paymentId} FOR UPDATE`;
    if (!locked) throw new OrderError("Ödeme kaydı bulunamadı");
    if (locked.status === "SUCCEEDED") return { duplicate: true };
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { order: { include: { items: true, customer: true, reservations: true } } } });
    const order = payment.order;
    if (info.paidKurus != null && info.paidKurus !== payment.amountKurus) {
      await tx.payment.update({ where: { id: paymentId }, data: { status: "FAILED", failureReason: `Tutar uyuşmazlığı: ${info.paidKurus} ≠ ${payment.amountKurus}`, rawLast: info.raw as Prisma.InputJsonValue } });
      await enqueue("ops.alert", { kind: "payment_amount_mismatch", orderId: order.id }, {}, tx);
      return { duplicate: false, mismatch: true };
    }
    await tx.payment.update({ where: { id: paymentId }, data: { status: "SUCCEEDED", providerPayId: info.providerPayId, rawLast: (info.raw ?? undefined) as Prisma.InputJsonValue | undefined } });

    // Rezervasyon süresi dolmuş olsa bile ödeme alındıysa stok yeniden kontrol edilir
    for (const it of order.items) {
      const res = order.reservations.find((r) => r.variantId === it.variantId && r.status === "ACTIVE");
      if (res) {
        await tx.productVariant.update({ where: { id: it.variantId }, data: { stock: { decrement: it.quantity }, reserved: { decrement: it.quantity } } });
        await tx.stockReservation.update({ where: { id: res.id }, data: { status: "CONSUMED" } });
      } else {
        await tx.productVariant.update({ where: { id: it.variantId }, data: { stock: { decrement: it.quantity } } });
        await enqueue("ops.alert", { kind: "paid_after_reservation_expired", orderId: order.id, variantId: it.variantId }, {}, tx);
      }
      await tx.stockMovement.create({ data: { variantId: it.variantId, type: "SALE", quantity: -it.quantity, orderId: order.id, reason: order.number } });
    }
    const fromStatus = order.status;
    await tx.order.update({ where: { id: order.id }, data: { status: "PAID", paidAt: new Date() } });
    await tx.orderEvent.create({ data: { orderId: order.id, kind: "payment", from: fromStatus, to: "PAID", message: `Ödeme onaylandı (${payment.provider}/${payment.mode})`, actor: info.actor } });

    if (order.couponCode) {
      const coupon = await tx.coupon.findUnique({ where: { code: order.couponCode } });
      if (coupon) {
        await tx.couponUsage.upsert({ where: { orderId: order.id }, create: { couponId: coupon.id, customerId: order.customerId, orderId: order.id }, update: {} });
        await tx.coupon.update({ where: { id: coupon.id }, data: { usedCount: { increment: 1 } } });
      }
    }
    const link = `${siteUrl()}/hesabim/siparisler/${order.number}`;
    await queueMessage({ channel: "EMAIL", templateKey: "payment_success", to: order.customer.email, vars: { ad: order.customer.name, siparisNo: order.number, tutar: formatTRY(order.totalKurus), link }, dedupeKey: `paid:${order.id}` }, tx);
    const inv = await getSetting("invoice");
    if (inv.issueOn === "PAID") await enqueue("invoice.issue", { orderId: order.id }, { dedupeKey: `inv:${order.id}` }, tx);
    // Mağaza sahibine yeni sipariş bildirimi (Yetkiler ve ayarlar → Şirket bilgileri → Sipariş bildirim e-postası)
    const company = await getSetting("company");
    const notifyTo = (company.orderNotifyEmail || company.email).trim();
    if (notifyTo && !order.isDemo) {
      await queueMessage({ channel: "EMAIL", templateKey: "admin_new_order", to: notifyTo, vars: { ad: order.customer.name, siparisNo: order.number, tutar: formatTRY(order.totalKurus), link: `${siteUrl()}/admin/siparisler/${order.id}` }, dedupeKey: `adminpaid:${order.id}` }, tx);
    }
    // Yöneticilere yeni sipariş SMS'i (Entegrasyon bilgileri → SMS (Netgsm) → yeni sipariş telefonları)
    if (!order.isDemo) {
      await loadSecrets();
      const phones = [...new Set(["NETGSM_ADMIN_PHONE_1", "NETGSM_ADMIN_PHONE_2"].map((k) => (cfg(k) ?? "").replace(/\D/g, "")).filter((p) => p.length >= 10))];
      for (const [i, phone] of phones.entries()) {
        await queueMessage({ channel: "SMS", templateKey: "admin_new_order", to: phone, vars: { ad: order.customer.name, siparisNo: order.number, tutar: formatTRY(order.totalKurus).replace("₺", "TL") }, dedupeKey: `adminsms:${order.id}:${i}` }, tx);
      }
    }
    // Doğrulanmış satış: GA4 sunucu taraflı purchase (yapılandırılmamışsa iş atlanır)
    if (order.gaClientId && !order.isDemo) await enqueue("analytics.purchase", { orderId: order.id }, { dedupeKey: `ga4:${order.id}` }, tx);
    await audit({ actorType: info.actor === "webhook" ? "webhook" : "system", action: "order.paid", entity: "Order", entityId: order.id, after: { status: "PAID" } }, tx);
    return { duplicate: false };
  });
}

export async function failPayment(paymentId: string, reason: string, raw?: unknown) {
  return db.$transaction(async (tx) => {
    const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { order: { include: { customer: true } } } });
    if (p.status === "SUCCEEDED" || p.status === "FAILED") return;
    await tx.payment.update({ where: { id: paymentId }, data: { status: "FAILED", failureReason: reason.slice(0, 500), rawLast: (raw ?? undefined) as Prisma.InputJsonValue | undefined } });
    if (p.order.status === "PENDING_PAYMENT") {
      await tx.order.update({ where: { id: p.orderId }, data: { status: "PAYMENT_FAILED" } });
      await tx.orderEvent.create({ data: { orderId: p.orderId, kind: "payment", from: "PENDING_PAYMENT", to: "PAYMENT_FAILED", message: reason.slice(0, 300), actor: "system" } });
      await queueMessage({ channel: "EMAIL", templateKey: "payment_failed", to: p.order.customer.email, vars: { ad: p.order.customer.name, siparisNo: p.order.number, link: `${siteUrl()}/sepetim` }, dedupeKey: `payfail:${p.id}` }, tx);
    }
  });
}

/** Ödenmemiş siparişin rezervasyonunu bırakır (süre dolumu veya iptal). */
export async function releaseReservations(orderId: string, tx: Tx, reason: string) {
  const res = await tx.stockReservation.findMany({ where: { orderId, status: "ACTIVE" } });
  for (const r of res) {
    await tx.productVariant.update({ where: { id: r.variantId }, data: { reserved: { decrement: r.quantity } } });
    await tx.stockReservation.update({ where: { id: r.id }, data: { status: "RELEASED" } });
    await tx.stockMovement.create({ data: { variantId: r.variantId, type: "RELEASE", quantity: 0, orderId, reason } });
  }
  // Kullanılan sadakat puanını iade et
  const redeem = await tx.loyaltyTransaction.findUnique({ where: { orderId_kind: { orderId, kind: "REDEEM" } } });
  if (redeem) {
    const rev = await tx.loyaltyTransaction.findUnique({ where: { orderId_kind: { orderId, kind: "REVERSAL" } } });
    if (!rev) {
      await tx.loyaltyAccount.update({ where: { id: redeem.accountId }, data: { balance: { increment: -redeem.points } } });
      await tx.loyaltyTransaction.create({ data: { accountId: redeem.accountId, points: -redeem.points, kind: "REVERSAL", orderId, note: "Kullanılan puan iadesi" } });
    }
  }
}

export async function expireReservation(orderId: string) {
  await db.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { customer: true } });
    if (!order || !["PENDING_PAYMENT", "PAYMENT_FAILED"].includes(order.status)) return;
    const pending = await tx.payment.findFirst({ where: { orderId, status: "SUCCEEDED" } });
    if (pending) return;
    await releaseReservations(orderId, tx, "Ödeme süresi doldu");
    await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    await tx.orderEvent.create({ data: { orderId, kind: "status", from: order.status, to: "CANCELLED", message: "Ödeme süresi dolduğu için rezervasyon bırakıldı", actor: "system" } });
    await queueMessage({ channel: "EMAIL", templateKey: "cancel", to: order.customer.email, vars: { ad: order.customer.name, siparisNo: order.number }, dedupeKey: `cancel:${orderId}` }, tx);
  });
}

/** Personel durum değişikliği (state machine kontrolü + audit). */
export async function changeOrderStatus(orderId: string, to: OrderStatus, staffId: string, note?: string) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { customer: true, shipments: true, items: true } });
    if (!canTransition(ORDER_TRANSITIONS, order.status, to)) throw new OrderError(`${ORDER_LABELS[order.status]} → ${ORDER_LABELS[to]} geçişi yapılamaz`);
    if (to === "SHIPPED" && !order.shipments.some((s) => s.trackingNo && !s.isReturn)) throw new OrderError("Kargoya geçiş için takip numarası gerekir");
    if (to === "CANCELLED") return cancelOrderTx(tx, order.id, staffId, note ?? "Personel iptali");
    if (to === "REFUNDED" || to === "PARTIALLY_REFUNDED") throw new OrderError("İadeler iade ekranından yapılır");
    const data: Prisma.OrderUpdateInput = { status: to };
    if (to === "DELIVERED") data.deliveredAt = new Date();
    await tx.order.update({ where: { id: orderId }, data });
    await tx.orderEvent.create({ data: { orderId, kind: "status", from: order.status, to, message: note, actor: `staff:${staffId}` } });
    await audit({ staffId, action: "order.status", entity: "Order", entityId: orderId, before: { status: order.status }, after: { status: to }, reason: note }, tx);
    const link = `${siteUrl()}/hesabim/siparisler/${order.number}`;
    if (to === "DELIVERED") {
      await queueMessage({ channel: "EMAIL", templateKey: "delivered", to: order.customer.email, vars: { ad: order.customer.name, siparisNo: order.number, link: `${link}?degerlendir=1#urunler` }, dedupeKey: `delivered:${order.id}` }, tx);
      await earnLoyalty(tx, order.id);
    }
    if (to === "SHIPPED") {
      const inv = await getSetting("invoice");
      if (inv.issueOn === "SHIPPED") await enqueue("invoice.issue", { orderId }, { dedupeKey: `inv:${orderId}` }, tx);
    }
    return { ok: true };
  });
}

async function cancelOrderTx(tx: Tx, orderId: string, staffId: string | null, reason: string) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { customer: true, items: true, payments: true } });
  if (["SHIPPED", "DELIVERED", "CANCELLED", "REFUNDED"].includes(order.status)) throw new OrderError("Bu sipariş iptal edilemez; iade sürecini kullanın");
  if (order.status === "PENDING_PAYMENT" || order.status === "PAYMENT_FAILED") {
    await releaseReservations(orderId, tx, "Sipariş iptali");
  } else {
    // Ödenmiş sipariş: stoğu geri ekle + tam iade kaydı oluştur (sağlayıcı iadesi kuyrukta)
    for (const it of order.items) {
      await tx.productVariant.update({ where: { id: it.variantId }, data: { stock: { increment: it.quantity } } });
      await tx.stockMovement.create({ data: { variantId: it.variantId, type: "CANCEL", quantity: it.quantity, orderId, reason: "İptal" } });
    }
    const refund = await tx.refund.create({ data: { orderId, amountKurus: order.totalKurus, items: order.items.map((i) => ({ orderItemId: i.id, qty: i.quantity })), reason, status: "APPROVED", restock: true, staffId } });
    await enqueue("refund.process", { refundId: refund.id }, { dedupeKey: `refund:${refund.id}` }, tx);
    await reverseOrderBenefits(tx, orderId);
  }
  await tx.order.update({ where: { id: orderId }, data: { status: "CANCELLED", cancelledAt: new Date() } });
  await tx.orderEvent.create({ data: { orderId, kind: "status", from: order.status, to: "CANCELLED", message: reason, actor: staffId ? `staff:${staffId}` : "customer" } });
  await audit({ staffId, action: "order.cancel", entity: "Order", entityId: orderId, before: { status: order.status }, after: { status: "CANCELLED" }, reason }, tx);
  await queueMessage({ channel: "EMAIL", templateKey: "cancel", to: order.customer.email, vars: { ad: order.customer.name, siparisNo: order.number }, dedupeKey: `cancel:${orderId}` }, tx);
  return { ok: true };
}

export async function cancelOrder(orderId: string, staffId: string | null, reason: string) {
  return db.$transaction((tx) => cancelOrderTx(tx, orderId, staffId, reason));
}

/** Kupon kullanımını ve kazanılmış/harcanmış puanı tersine çevirir. */
async function reverseOrderBenefits(tx: Tx, orderId: string) {
  const usage = await tx.couponUsage.findUnique({ where: { orderId } });
  if (usage && !usage.reversed) {
    await tx.couponUsage.update({ where: { id: usage.id }, data: { reversed: true } });
    await tx.coupon.update({ where: { id: usage.couponId }, data: { usedCount: { decrement: 1 } } });
  }
  await releaseReservations(orderId, tx, "Fayda iadesi");
  const earn = await tx.loyaltyTransaction.findUnique({ where: { orderId_kind: { orderId, kind: "EARN" } } });
  const earnRev = await tx.loyaltyTransaction.findFirst({ where: { orderId, kind: "ADJUST", note: "Kazanım iptali" } });
  if (earn && !earnRev) {
    await tx.loyaltyAccount.update({ where: { id: earn.accountId }, data: { balance: { decrement: earn.points } } });
    await tx.loyaltyTransaction.create({ data: { accountId: earn.accountId, points: -earn.points, kind: "ADJUST", note: "Kazanım iptali" } });
  }
}

/** Teslimde sadakat puanı kazanımı (idempotent: orderId+EARN benzersiz). */
export async function earnLoyalty(tx: Tx, orderId: string) {
  const settings = await tx.loyaltySettings.findUnique({ where: { id: 1 } });
  if (!settings?.enabled) return;
  const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } });
  if (order.isTest && process.env.APP_ENV === "production") return;
  const acc = await tx.loyaltyAccount.upsert({ where: { customerId: order.customerId }, create: { customerId: order.customerId }, update: {} });
  const tiers = await tx.loyaltyTier.findMany({ orderBy: { minSpendKurus: "desc" } });
  const spent = await tx.order.aggregate({ where: { customerId: order.customerId, status: { in: ["DELIVERED", "PARTIALLY_REFUNDED"] } }, _sum: { totalKurus: true } });
  const tier = tiers.find((t) => (spent._sum.totalKurus ?? 0) >= t.minSpendKurus) ?? tiers[tiers.length - 1];
  const rate = tier?.earnRateBps ?? 100;
  const points = Math.floor(((order.totalKurus - order.shippingKurus) / 100) * (rate / 100));
  if (points <= 0) return;
  const exists = await tx.loyaltyTransaction.findUnique({ where: { orderId_kind: { orderId, kind: "EARN" } } });
  if (exists) return;
  await tx.loyaltyTransaction.create({ data: { accountId: acc.id, points, kind: "EARN", orderId, expiresAt: new Date(Date.now() + settings.expiryDays * 864e5) } });
  await tx.loyaltyAccount.update({ where: { id: acc.id }, data: { balance: { increment: points }, tierId: tier?.id } });
}

/** Kısmi/tam iade: seçilen kalemler, stok geri ekleme, puan ters işlemi, sağlayıcı iadesi kuyruğu. */
export async function createRefund(orderId: string, lines: { orderItemId: string; qty: number }[], reason: string, restock: boolean, staffId: string, opts: { deductionKurus?: number; returnRequestId?: string; tx?: Tx } = {}) {
  const run = async (tx: Tx) => {
    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true, customer: true } });
    if (!["PAID", "PREPARING", "SHIPPED", "DELIVERED", "PARTIALLY_REFUNDED"].includes(order.status)) throw new OrderError("Bu sipariş için iade yapılamaz");
    let amount = 0;
    for (const l of lines) {
      const it = order.items.find((i) => i.id === l.orderItemId);
      if (!it || l.qty <= 0 || l.qty > it.quantity - it.refundedQty) throw new OrderError("Geçersiz iade adedi");
      amount += Math.round((it.lineTotalKurus * l.qty) / it.quantity);
      await tx.orderItem.update({ where: { id: it.id }, data: { refundedQty: { increment: l.qty } } });
      if (restock) {
        await tx.productVariant.update({ where: { id: it.variantId }, data: { stock: { increment: l.qty } } });
        await tx.stockMovement.create({ data: { variantId: it.variantId, type: "RETURN", quantity: l.qty, orderId, reason, staffId } });
      }
    }
    const items = await tx.orderItem.findMany({ where: { orderId } });
    const full = items.every((i) => i.refundedQty >= i.quantity);
    if (full) amount += order.shippingKurus;
    // İade/değişim kontrolünde değer kaybı düşülebilir (personel kararı, gerekçeli)
    const deduction = Math.max(0, Math.min(amount, Math.round(opts.deductionKurus ?? 0)));
    amount -= deduction;
    const refund = await tx.refund.create({ data: { orderId, amountKurus: amount, items: lines, reason: deduction ? `${reason} · değer kaybı ${formatTRY(deduction)}` : reason, status: "APPROVED", restock, staffId, returnRequestId: opts.returnRequestId ?? null } });
    const to = full ? "REFUNDED" : "PARTIALLY_REFUNDED";
    await tx.order.update({ where: { id: orderId }, data: { status: to } });
    await tx.orderEvent.create({ data: { orderId, kind: "status", from: order.status, to, message: `İade: ${formatTRY(amount)} · ${reason}`, actor: `staff:${staffId}` } });
    // Puan ters işlemi (oransal)
    const earn = await tx.loyaltyTransaction.findUnique({ where: { orderId_kind: { orderId, kind: "EARN" } } });
    if (earn) {
      // Önceki kısmi iadelerde geri alınan puan düşülür; bakiye eksiye düşürülmez (harcanmış puan için not düşülür)
      const tag = `İade ters işlemi ${order.number}`;
      const prior = await tx.loyaltyTransaction.aggregate({ where: { accountId: earn.accountId, kind: "ADJUST", note: { startsWith: tag } }, _sum: { points: true } });
      const remaining = earn.points + (prior._sum.points ?? 0);
      const wanted = full ? remaining : Math.min(remaining, Math.floor((earn.points * amount) / Math.max(1, order.totalKurus)));
      const [acc] = await tx.$queryRaw<{ balance: number }[]>`SELECT "balance" FROM "LoyaltyAccount" WHERE "id"=${earn.accountId} FOR UPDATE`;
      const back = Math.max(0, Math.min(wanted, acc?.balance ?? 0));
      if (back > 0) {
        await tx.loyaltyAccount.update({ where: { id: earn.accountId }, data: { balance: { decrement: back } } });
        await tx.loyaltyTransaction.create({ data: { accountId: earn.accountId, points: -back, kind: "ADJUST", note: `${tag} · ${refund.id}${back < wanted ? ` · ${wanted - back} puan zaten harcanmıştı` : ""}` } });
      }
    }
    if (full) {
      const usage = await tx.couponUsage.findUnique({ where: { orderId } });
      if (usage && !usage.reversed) {
        await tx.couponUsage.update({ where: { id: usage.id }, data: { reversed: true } });
        await tx.coupon.update({ where: { id: usage.couponId }, data: { usedCount: { decrement: 1 } } });
      }
    }
    await enqueue("refund.process", { refundId: refund.id }, { dedupeKey: `refund:${refund.id}` }, tx);
    await enqueue("invoice.refund", { orderId, refundId: refund.id }, { dedupeKey: `invref:${refund.id}` }, tx);
    await audit({ staffId, action: "order.refund", entity: "Order", entityId: orderId, after: { refundId: refund.id, amount, lines }, reason }, tx);
    return refund;
  };
  return opts.tx ? run(opts.tx) : db.$transaction(run);
}
