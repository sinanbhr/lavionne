import { db } from "@/lib/db";

const PAID_STATUSES = ["PAID", "PREPARING", "SHIPPED", "DELIVERED"];

export type WebConversion = {
  adsSendTo: string | null; // "AW-…/etiket" — Ads ayarı eksikse null
  value: number; // TL, gerçek ödenen sipariş toplamı
  currency: "TRY";
  transactionId: string; // değişmeyen sipariş numarası
};

/**
 * Tarayıcıda basılacak satın alma / Google Ads dönüşümünü sunucuda "talep eder".
 * Yalnızca: PayTR'nin imzalı bildirimiyle ödenmiş (PAID ve sonrası), test/demo olmayan, canlı ortamdaki ve
 * daha önce basılmamış sipariş için BİR KEZ döner (atomik webConversionAt işareti). Aksi halde null.
 */
export async function claimWebConversion(
  o: { id: string; number: string; status: string; isTest: boolean; isDemo: boolean; totalKurus: number },
  seo: { adsId?: string | null; adsLabel?: string | null },
): Promise<WebConversion | null> {
  // LV_DONUSUM_TEST=1 yalnızca yerel tarayıcı testinde kullanılır; sunucuda tanımlı değildir
  const live = (process.env.APP_ENV ?? "development") === "production" || process.env.LV_DONUSUM_TEST === "1";
  if (!live || o.isTest || o.isDemo || !PAID_STATUSES.includes(o.status)) return null;
  const claimed = await db.order.updateMany({ where: { id: o.id, webConversionAt: null }, data: { webConversionAt: new Date() } });
  if (claimed.count !== 1) return null;
  const adsSendTo = /^AW-\d+$/.test(seo.adsId ?? "") && seo.adsLabel ? `${seo.adsId}/${seo.adsLabel}` : null;
  return { adsSendTo, value: o.totalKurus / 100, currency: "TRY", transactionId: o.number };
}
