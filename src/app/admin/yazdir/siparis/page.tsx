import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { getSetting } from "@/lib/settings";
import { formatTRY } from "@/lib/money";
import { audit } from "@/lib/audit";
import { PrintNow } from "@/components/admin/OrderBulk";

/** Paketleme fişi / sipariş çıktısı. Varsayılan fiyatsız (hediye paketlerine uygun); ?fiyat=1 ile tutarlar gösterilir. */
export default async function PrintOrders({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { staff } = await requireStaffPage("orders");
  const sp = await searchParams;
  const ids = ([] as string[]).concat(sp.id ?? []).slice(0, 100);
  const withPrice = sp.fiyat === "1";
  const [orders, brand, company] = await Promise.all([
    db.order.findMany({ where: { id: { in: ids } }, orderBy: { placedAt: "asc" }, include: { items: true, customer: { select: { name: true, email: true } } } }),
    getSetting("brand"), getSetting("company"),
  ]);
  await audit({ staffId: staff.id, action: "order.print", entity: "Order", after: { count: orders.length } });
  return (
    <div className="lv-print">
      <style>{`
        body{background:#fff}
        .lv-print{font-family:Arial,Helvetica,sans-serif;color:#22221f;max-width:820px;margin:0 auto;padding:24px}
        .lv-slip{padding:28px 0;border-bottom:1px dashed #bbb;page-break-after:always;break-after:page}
        .lv-slip:last-child{border-bottom:0}
        .lv-slip header{display:flex;justify-content:space-between;align-items:flex-start;gap:20px}
        .lv-slip header img{height:42px}
        .lv-slip h1{font-size:22px;margin:0}
        .lv-slip .cols{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin:22px 0;font-size:14px;line-height:1.55}
        .lv-slip h2{font-size:11px;letter-spacing:.14em;text-transform:uppercase;color:#77756d;margin:0 0 6px}
        .lv-slip table{width:100%;border-collapse:collapse;font-size:14px}
        .lv-slip th,.lv-slip td{text-align:left;padding:9px 6px;border-bottom:1px solid #e3dfd7}
        .lv-slip td.box{width:28px}.lv-slip td.box span{display:inline-block;width:16px;height:16px;border:1.5px solid #22221f}
        .lv-slip .note{margin-top:16px;padding:12px;border:1px solid #e3dfd7;font-size:14px}
        .lv-slip footer{margin-top:22px;font-size:12px;color:#77756d}
        .lv-bar{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-bottom:10px;font-size:13px}
        @media print{.lv-bar{display:none}.lv-print{padding:0}}
      `}</style>
      <div className="lv-bar lv-noprint"><span>{orders.length} sipariş · {withPrice ? "tutarlı çıktı" : "fiyatsız paketleme fişi"}</span><PrintNow /></div>
      {orders.length ? orders.map((o) => {
        const a = o.shippingAddress as Record<string, string>;
        return (
          <section key={o.id} className="lv-slip">
            <header>
              <img src={brand.logoDesktop} alt={brand.logoAlt} />
              <div style={{ textAlign: "right" }}><h1>{o.number}</h1><small>{o.placedAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</small>{o.isTest ? <div><strong>TEST SİPARİŞİ</strong></div> : null}</div>
            </header>
            <div className="cols">
              <div><h2>Teslimat</h2>{a.fullName}<br />{a.phone}<br />{a.line}<br />{a.district} / {a.city}{a.postalCode ? ` ${a.postalCode}` : ""}</div>
              <div><h2>Gönderen</h2>{company.legalName || brand.name}<br />{company.address}<br />{company.phone}</div>
            </div>
            <table>
              <thead><tr><th /><th>Ürün</th><th>SKU</th><th>Adet</th>{withPrice ? <th>Tutar</th> : null}</tr></thead>
              <tbody>{o.items.map((i) => (
                <tr key={i.id}><td className="box"><span /></td><td>{i.productName}{i.variantName !== "Standart" ? ` · ${i.variantName}` : ""}</td><td>{i.sku}</td><td><strong>{i.quantity}</strong></td>{withPrice ? <td>{formatTRY(i.lineTotalKurus)}</td> : null}</tr>
              ))}</tbody>
            </table>
            {withPrice ? <p style={{ textAlign: "right", fontSize: 15 }}>Kargo {formatTRY(o.shippingKurus)} · <strong>Toplam {formatTRY(o.totalKurus)}</strong></p> : null}
            {o.note ? <div className="note"><strong>Müşteri notu:</strong> {o.note}</div> : null}
            <footer>{brand.tagline} · Bizi tercih ettiğiniz için teşekkür ederiz.</footer>
          </section>
        );
      }) : <p>Yazdırılacak sipariş bulunamadı.</p>}
    </div>
  );
}
