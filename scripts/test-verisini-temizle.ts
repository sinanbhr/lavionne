/**
 * Canlıya geçişten önce TEST siparişlerini (isTest=true) ve bağlı kayıtları siler; stok, rezervasyon,
 * kupon kullanımı ve Dünya puanlarını geri alır. Ürünler, kategoriler, müşteriler ve ayarlar korunur.
 * Kullanım: npx tsx scripts/test-verisini-temizle.ts          (yalnızca rapor)
 *           npx tsx scripts/test-verisini-temizle.ts --onay   (siler)
 *           --tumu ile: isTest işaretine bakmadan TÜM siparişleri (demo hariç), iadeleri, faturaları ve
 *           gönderilemeyen e-posta/SMS kayıtlarını siler; sipariş numarası sayacı başa (LV-100001) döner.
 *           Yalnızca gerçek satışa başlamadan önce kullanılır.
 */
import { PrismaClient } from "@prisma/client";

export async function cleanTestData(db: PrismaClient, apply: boolean, all = false) {
  const orders = await db.order.findMany({ where: all ? { isDemo: false } : { isTest: true }, select: { id: true, number: true } });
  const ids = orders.map((o) => o.id);
  const report = { siparis: ids.length, stokHareketi: 0, rezervasyon: 0, kupon: 0, puan: 0, kampanyaSayaci: 0, hataliMesaj: all ? await db.outboundMessage.count({ where: { status: "FAILED" } }) : 0 };
  if (!ids.length && !apply) return report;
  if (all) report.kampanyaSayaci = await db.promoStat.count();
  const [moves, resv, coupons, loyalty] = await Promise.all([
    db.stockMovement.findMany({ where: { orderId: { in: ids } } }),
    db.stockReservation.findMany({ where: { orderId: { in: ids }, status: "ACTIVE" } }),
    db.couponUsage.findMany({ where: { orderId: { in: ids }, reversed: false } }),
    db.loyaltyTransaction.findMany({ where: { orderId: { in: ids } } }),
  ]);
  Object.assign(report, { stokHareketi: moves.length, rezervasyon: resv.length, kupon: coupons.length, puan: loyalty.length, kampanyaSayaci: await db.promoStat.count() });
  if (!apply) return report;
  await db.$transaction(async (tx) => {
    // Stok: test siparişlerinin net etkisini geri al (satış −, iade + hareketleri)
    const net = new Map<string, number>();
    for (const m of moves) net.set(m.variantId, (net.get(m.variantId) ?? 0) + m.quantity);
    for (const [variantId, q] of net) if (q !== 0) await tx.productVariant.update({ where: { id: variantId }, data: { stock: { increment: -q } } });
    for (const r of resv) await tx.productVariant.update({ where: { id: r.variantId }, data: { reserved: { decrement: r.quantity } } });
    await tx.productVariant.updateMany({ where: { reserved: { lt: 0 } }, data: { reserved: 0 } });
    await tx.stockMovement.deleteMany({ where: { orderId: { in: ids } } });
    for (const c of coupons) await tx.coupon.update({ where: { id: c.couponId }, data: { usedCount: { decrement: 1 } } });
    await tx.coupon.updateMany({ where: { usedCount: { lt: 0 } }, data: { usedCount: 0 } });
    await tx.couponUsage.deleteMany({ where: { orderId: { in: ids } } });
    const accounts = [...new Set(loyalty.map((l) => l.accountId))];
    await tx.loyaltyTransaction.deleteMany({ where: { orderId: { in: ids } } });
    for (const a of accounts) {
      const sum = await tx.loyaltyTransaction.aggregate({ where: { accountId: a }, _sum: { points: true } });
      await tx.loyaltyAccount.update({ where: { id: a }, data: { balance: Math.max(0, sum._sum.points ?? 0) } });
    }
    await tx.returnRequest.updateMany({ where: { exchangeOrderId: { in: ids } }, data: { exchangeOrderId: null } });
    await tx.order.deleteMany({ where: { id: { in: ids } } }); // ödeme, fatura, kargo, iade, olaylar cascade
    await tx.promoStat.deleteMany({});
    await tx.rateLimit.deleteMany({});
    if (all) {
      await tx.outboundMessage.deleteMany({ where: { status: "FAILED" } });
      await tx.orderCounter.upsert({ where: { id: 1 }, create: { id: 1, value: 100000 }, update: { value: 100000 } });
    }
    await tx.auditLog.create({ data: { actorType: "system", action: all ? "go-live.reset-orders" : "go-live.clean-test-data", entity: "Order", after: report } });
  });
  return report;
}

if (process.argv[1]?.includes("test-verisini-temizle")) {
  const db = new PrismaClient();
  const apply = process.argv.includes("--onay");
  cleanTestData(db, apply, process.argv.includes("--tumu"))
    .then((r) => { console.log(apply ? "Silindi / geri alındı:" : "Silinecek (önizleme, --onay ile uygulanır):", JSON.stringify(r)); })
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => db.$disconnect());
}
