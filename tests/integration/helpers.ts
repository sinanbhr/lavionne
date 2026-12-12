import { db } from "@/lib/db";
import { priceCart } from "@/lib/commerce/pricing";
import { hashPassword, hmacSha256, randomToken } from "@/lib/crypto";
import type { CartView } from "@/lib/services/cart";

export async function resetDb() {
  const tables = await db.$queryRaw<{ tablename: string }[]>`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> '_prisma_migrations'`;
  await db.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(",")} RESTART IDENTITY CASCADE`);
  await db.orderCounter.create({ data: { id: 1, value: 100000 } });
  await db.loyaltySettings.create({ data: { id: 1 } });
}

export async function seedCatalog(stock = 5, priceKurus = 69000) {
  const cat = await db.category.create({ data: { name: "Işık & Mum", slug: `isik-mum-${randomToken(3).toLowerCase()}` } });
  const p = await db.product.create({ data: { name: "Colonne", slug: `colonne-${randomToken(3).toLowerCase()}`, status: "PUBLISHED", categoryId: cat.id, variants: { create: { sku: `SKU-${randomToken(4)}`, priceKurus, stock } } }, include: { variants: true } });
  return { product: p, variant: p.variants[0]!, category: cat };
}

export async function customer(over: { status?: "ACTIVE" | "PAUSED" | "SUSPENDED" } = {}) {
  return db.customer.create({ data: { email: `c${randomToken(5).toLowerCase()}@test.local`, name: "Test Kişi", passwordHash: await hashPassword("GuvenliSifre2026"), emailVerifiedAt: new Date(), status: over.status ?? "ACTIVE", loyaltyAccount: { create: {} } } });
}

export function cart(lines: { variantId: string; productId: string; categoryId: string | null; unitKurus: number; quantity: number }[], coupon: Parameters<typeof priceCart>[0]["coupon"] = null): CartView {
  const pricing = priceCart({ lines: lines.map((l) => ({ ...l, name: "Ürün", taxRateBps: 2000 })), shipping: { flatKurus: 7900, freeOverKurus: 150000 }, coupon });
  return { cartId: null, couponCode: coupon?.code ?? null, couponError: null, items: [], pricing, warnings: [], count: lines.length, loyaltyBalance: 0 } as unknown as CartView;
}

export const addr = { fullName: "Test Kişi", phone: "05321234567", city: "İstanbul", district: "Kadıköy", line: "Moda Cad. No:1" };
export const billing = { type: "INDIVIDUAL" as const, fullName: "Test Kişi", address: "Moda Cad. No:1", city: "İstanbul", district: "Kadıköy" };

export function mockWebhook(token: string, conversationId: string, status: "SUCCESS" | "FAILURE", eventId = `evt_${randomToken(6)}`) {
  const body = JSON.stringify({ eventId, token, conversationId, status });
  return { body, headers: new Headers({ "x-mock-signature": hmacSha256(process.env.MOCK_WEBHOOK_SECRET ?? "mock-dev-secret", body) }) };
}
