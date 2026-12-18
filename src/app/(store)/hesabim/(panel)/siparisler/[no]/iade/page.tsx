import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/session";
import { eligibility, RETURN_REASONS, USAGE_LABEL } from "@/lib/services/returns";
import { ReturnForm, type ExchangeOption } from "@/components/store/ReturnForm";

export const metadata = { title: "İade veya değişim talebi" };
const fmtDate = (d: Date) => d.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "long", year: "numeric" });

export default async function ReturnRequestPage({ params }: { params: Promise<{ no: string }> }) {
  const c = await requireCustomer();
  const { no } = await params;
  const o = await db.order.findFirst({ where: { number: no, customerId: c.id }, select: { id: true } });
  if (!o) notFound();
  const el = await eligibility(o.id);
  if (!el.canRequest) return (
    <>
      <h1 style={{ marginTop: 0 }}>İade veya değişim</h1>
      <p>Bu sipariş için şu an iade veya değişim talebi oluşturulamıyor. Sipariş teslim edilmemiş olabilir ya da tüm ürünler için zaten talep oluşturulmuş olabilir.</p>
      <p><Link className="mini" href={`/hesabim/siparisler/${no}`}>← Siparişe dön</Link></p>
    </>
  );
  // Değişim seçenekleri: aynı ürünün diğer seçenekleri + fiyatı eşit/daha düşük, stokta olan ürünler
  const variants = el.settings.exchangeEnabled ? await db.productVariant.findMany({
    where: { active: true, product: { status: "PUBLISHED", archivedAt: null, isDemo: el.order.isDemo ? undefined : false } },
    include: { product: { select: { id: true, name: true } } }, orderBy: [{ product: { name: "asc" } }, { sortOrder: "asc" }], take: 300,
  }) : [];
  const items = el.items.filter((x) => x.max > 0).map((x) => {
    const opts: ExchangeOption[] = variants
      .filter((v) => (v.salePriceKurus ?? v.priceKurus) <= x.item.unitPriceKurus && v.stock - v.reserved > 0)
      .map((v) => ({ id: v.id, label: `${v.product.name}${v.name !== "Standart" ? ` · ${v.name}` : ""}`, priceKurus: v.salePriceKurus ?? v.priceKurus, same: v.productId === x.item.productId }))
      .sort((a, b) => Number(b.same) - Number(a.same));
    return { id: x.item.id, name: x.item.productName, variant: x.item.variantName, image: x.item.imageUrl, unitKurus: x.item.unitPriceKurus, max: x.max, returnable: x.returnable, options: opts.slice(0, 60) };
  });
  return (
    <>
      <p className="small"><Link href={`/hesabim/siparisler/${no}`}>← {no}</Link></p>
      <h1 style={{ marginTop: 0 }}>İade veya değişim talebi</h1>
      <div className="lv-card lv-ret-rules">
        <p><strong>Nasıl işler?</strong> Talebinizi inceleyip onaylarız, ürünü anlaşmalı kargoyla ücretsiz gönderirsiniz. Ürün bize ulaşınca kontrol edilir; sonuç ve para iadesi ya da değişim size e-postayla bildirilir.</p>
        <ul className="small">
          {el.deadline ? <li>Cayma (koşulsuz iade) süresi: <strong>{el.withinWindow ? `${fmtDate(el.deadline)} tarihine kadar` : "doldu"}</strong>. Kusurlu veya hasarlı ürünler için süre şartı yoktur.</li> : null}
          <li>{el.settings.usedNotice}</li>
          <li>Kişiye özel üretilen ürünler, kusurlu değilse iade edilemez.</li>
        </ul>
      </div>
      <ReturnForm number={no} items={items} exchangeEnabled={el.settings.exchangeEnabled} withinWindow={el.withinWindow} photoRequired={el.settings.photoRequiredForDamage}
        reasons={Object.entries(RETURN_REASONS).map(([k, v]) => ({ key: k, label: v.label, defect: v.defect }))} usages={Object.entries(USAGE_LABEL).map(([k, v]) => ({ key: k, label: v }))} />
    </>
  );
}
