import Link from "next/link";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getCustomer } from "@/lib/session";
import { pageMeta } from "@/lib/seo";
import { cartView } from "@/lib/services/cart";
import { activeProvider } from "@/lib/services/payments";
import { CheckoutForm } from "@/components/store/CheckoutForm";

export const metadata = pageMeta({ title: "Ödeme", path: "/odeme", noindex: true });

export default async function CheckoutPage() {
  const c = await getCustomer();
  if (!c) redirect("/hesabim/giris?donus=/odeme");
  if (!c.emailVerifiedAt) redirect("/hesabim/dogrulama?donus=/odeme");
  const [cart, addresses, legal] = await Promise.all([
    cartView(),
    db.address.findMany({ where: { customerId: c.id }, orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] }),
    db.page.findMany({ where: { key: { in: ["mesafeli-satis", "on-bilgilendirme", "kvkk"] } }, select: { key: true, version: true, slug: true } }),
  ]);
  let providerMode = "mock";
  try { providerMode = (await activeProvider()).mode(); } catch { providerMode = "unavailable"; }
  if (providerMode === "unavailable" && cart.items.length) return (
    <div className="wrap lv-page"><h1>Ödeme</h1><p className="demoNote">Online ödeme çok kısa süre içinde açılacak. Sepetiniz kaydedildi; birazdan tekrar deneyebilirsiniz.</p><Link className="btn" href="/sepetim">Sepete dön ↗︎</Link></div>
  );
  if (!cart.items.length) return (
    <div className="wrap lv-page"><h1>Ödeme</h1><p>Sepetiniz boş.</p><Link className="btn" href="/urunler">Koleksiyonu keşfet ↗︎</Link></div>
  );
  return (
    <div className="wrap lv-page">
      <div className="eyebrow">GÜVENLİ ÖDEME</div>
      <h1>Ödeme.</h1>
      {c.status !== "ACTIVE" ? <p className="demoNote">Hesabınız şu anda yeni sipariş oluşturmaya kapalı. Lütfen bizimle iletişime geçin.</p> : null}
      {providerMode !== "live" ? <p className="demoNote"><span className="lv-badge-test">TEST MODU</span> Ödeme {providerMode === "mock" ? "test sağlayıcısı" : "sağlayıcının sandbox ortamı"} ile yapılır; gerçek tahsilat yapılmaz.</p> : null}
      <CheckoutForm
        customer={{ name: c.name, phone: c.phone ?? "" }}
        addresses={addresses.map((a) => ({ id: a.id, title: a.title, fullName: a.fullName, phone: a.phone, city: a.city, district: a.district, line: a.line, postalCode: a.postalCode ?? "" }))}
        legal={Object.fromEntries(legal.map((l) => [l.key, { version: l.version, slug: l.slug }]))}
        loyaltyBalance={cart.loyaltyBalance}
      />
    </div>
  );
}
