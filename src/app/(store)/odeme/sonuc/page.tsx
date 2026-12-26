import Link from "next/link";
import { db } from "@/lib/db";
import { getCustomer } from "@/lib/session";
import { formatTRY } from "@/lib/money";
import { pageMeta } from "@/lib/seo";
import { AdsConversionOnce, TrackOnce } from "@/components/store/Analytics";
import { gaItem } from "@/components/store/ga";
import { getSetting } from "@/lib/settings";
import { ga4ServerReady } from "@/lib/services/conversions";
import { loadSecrets } from "@/lib/secrets";

export const metadata = pageMeta({ title: "Ödeme sonucu", path: "/odeme/sonuc", noindex: true });

export default async function ResultPage({ searchParams }: { searchParams: Promise<{ siparis?: string }> }) {
  const { siparis } = await searchParams;
  const c = await getCustomer();
  const o = siparis && c ? await db.order.findFirst({ where: { number: siparis, customerId: c.id }, include: { items: true } }) : null;
  if (!o) return <div className="wrap lv-page"><h1>Sipariş bulunamadı.</h1><Link href="/hesabim/siparisler">Siparişlerim ↗︎</Link></div>;
  const paid = ["PAID", "PREPARING", "SHIPPED", "DELIVERED"].includes(o.status);
  const seo = await getSetting("seo");
  await loadSecrets();
  // Dönüşüm yalnızca: PayTR'nin imzalı bildirimiyle ÖDENMİŞ (PAID ve sonrası), test ödemesi olmayan, canlı ortamdaki
  // ve daha önce basılmamış siparişte bir kez basılır. Yenileme / tekrar ziyaret / başarısız / iptal → dönüşüm yok.
  // LV_DONUSUM_TEST=1 yalnızca yerel tarayıcı testinde kullanılır; sunucuda tanımlı değildir
  const live = (process.env.APP_ENV ?? "development") === "production" || process.env.LV_DONUSUM_TEST === "1";
  const claim = paid && live && !o.isTest && !o.isDemo
    ? (await db.order.updateMany({ where: { id: o.id, webConversionAt: null }, data: { webConversionAt: new Date() } })).count === 1
    : false;
  // Sunucu taraflı (doğrulanmış) GA4 gönderimi açıksa tarayıcıdan purchase gönderilmez; çift sayım önlenir
  const clientPurchase = claim && !(o.gaClientId && ga4ServerReady(seo.ga4Id));
  const adsSendTo = /^AW-\d+$/.test(seo.adsId ?? "") && seo.adsLabel ? `${seo.adsId}/${seo.adsLabel}` : "";
  return (
    <div className="wrap lv-page" style={{ maxWidth: 720 }}>
      {claim && adsSendTo ? <AdsConversionOnce sendTo={adsSendTo} value={o.totalKurus / 100} transactionId={o.number} /> : null}
      {clientPurchase ? <TrackOnce name="purchase" params={{ transaction_id: o.number, currency: "TRY", value: o.totalKurus / 100, tax: o.taxKurus / 100, shipping: o.shippingKurus / 100, ...(o.couponCode ? { coupon: o.couponCode } : {}), items: o.items.map((i) => gaItem({ sku: i.sku, name: i.productName, variant: i.variantName, priceKurus: i.unitPriceKurus, quantity: i.quantity })) }} /> : null}
      <div className="eyebrow">{o.number}</div>
      {paid ? (
        <>
          <h1>Teşekkür ederiz.</h1>
          <p>Siparişiniz alındı ve ödemeniz onaylandı. Toplam: <strong>{formatTRY(o.totalKurus)}</strong></p>
          {o.isTest ? <p className="demoNote"><span className="lv-badge-test">TEST</span> Bu sipariş test ödemesiyle oluşturuldu; gerçek tahsilat yapılmadı.</p> : null}
        </>
      ) : o.status === "PENDING_PAYMENT" ? (
        <><h1>Ödemeniz doğrulanıyor.</h1><p>Ödeme kuruluşundan onay bekleniyor. Bu sayfayı birkaç saniye sonra yenileyebilirsiniz.</p></>
      ) : (
        <><h1>Ödeme tamamlanamadı.</h1><p>Kartınızdan tahsilat yapılmadı. Tekrar deneyebilir veya farklı bir kart kullanabilirsiniz.</p></>
      )}
      <p style={{ marginTop: 20, display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Link className="btn" href={`/hesabim/siparisler/${o.number}`}>Siparişi görüntüle ↗︎</Link>
        <Link className="btn light" href="/urunler">Alışverişe devam et</Link>
      </p>
    </div>
  );
}
