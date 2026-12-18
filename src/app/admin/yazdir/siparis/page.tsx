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
        body{background:#e9e7e1;margin:0}
        .lv-print{font-family:Arial,Helvetica,sans-serif;color:#22221f;max-width:794px;margin:0 auto;padding:24px 16px}
        .lv-print img{width:auto;height:auto;object-fit:contain;display:block}
        .lv-print h1,.lv-print h2{font-family:Arial,Helvetica,sans-serif;letter-spacing:0}
        .lv-slip{background:#fff;padding:36px 40px;margin-bottom:18px;border:1px solid #d8d4c9;border-radius:10px;page-break-after:always;break-after:page}
        .lv-slip:last-child{page-break-after:auto;break-after:auto}
        .lv-slip header{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;padding-bottom:18px;border-bottom:2px solid #22221f}
        .lv-slip header img{height:40px!important;max-width:240px}
        .lv-slip .doc{text-align:right;min-width:0}
        .lv-slip .doc small{display:block;font-size:10px;letter-spacing:.18em;font-weight:700;color:#8a624c}
        .lv-slip h1{font-size:24px;font-weight:700;margin:4px 0 2px;white-space:nowrap}
        .lv-slip .doc span{font-size:12px;color:#5a584f}
        .lv-slip .test{display:inline-block;margin-top:6px;border:1.5px solid #22221f;padding:2px 8px;font-size:11px;font-weight:700;letter-spacing:.08em}
        .lv-slip .cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin:22px 0;font-size:13px;line-height:1.55}
        .lv-slip .cols>div{background:#f5f2eb;border-radius:8px;padding:12px 14px;min-width:0;overflow-wrap:anywhere}
        .lv-slip h2{font-size:10px;letter-spacing:.16em;text-transform:uppercase;color:#6b675e;margin:0 0 6px;font-weight:700}
        .lv-slip .missing{color:#8a2d1c;font-size:12px}
        .lv-slip table{width:100%;border-collapse:collapse;font-size:14px}
        .lv-slip th{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#6b675e;text-align:left;padding:8px 6px;border-bottom:1.5px solid #22221f}
        .lv-slip td{text-align:left;padding:12px 6px;border-bottom:1px solid #e3dfd7;vertical-align:middle}
        .lv-slip td.qty{font-size:18px;font-weight:700;text-align:center;width:60px}.lv-slip th.qty{text-align:center}
        .lv-slip td.box{width:28px}.lv-slip td.box span{display:inline-block;width:16px;height:16px;border:1.5px solid #22221f;border-radius:3px}
        .lv-slip td img{width:44px!important;height:44px!important;object-fit:cover!important;border-radius:6px}
        .lv-slip .sum{display:flex;justify-content:space-between;margin-top:12px;font-size:13px;color:#5a584f}
        .lv-slip .note{margin-top:16px;padding:12px 14px;border:1.5px dashed #8a624c;border-radius:8px;font-size:14px}
        .lv-slip .sign{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:28px;font-size:11px;color:#6b675e}
        .lv-slip .sign div{border-top:1px solid #bdb8ac;padding-top:6px}
        .lv-slip footer{margin-top:22px;font-size:12px;color:#6b675e;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
        .lv-slip footer i{font-family:Georgia,serif;color:#87634d}
        .lv-bar{display:flex;gap:10px;align-items:center;justify-content:space-between;margin-bottom:14px;font-size:13px;background:#faf9f6;border:1px solid #d8d4c9;border-radius:10px;padding:10px 14px}
        @media(max-width:640px){.lv-slip{padding:22px 16px}.lv-slip .cols{grid-template-columns:1fr}.lv-slip header{flex-wrap:wrap}}
        @media print{body{background:#fff}.lv-bar,.lv-noprint{display:none!important}.lv-print{padding:0;max-width:none}.lv-slip{border:0;border-radius:0;padding:0;margin:0}.lv-slip .cols>div{background:#fff;border:1px solid #d8d4c9}}
        @page{size:A4;margin:14mm}
      `}</style>
      <div className="lv-bar lv-noprint"><span>{orders.length} sipariş · {withPrice ? "tutarlı çıktı" : "fiyatsız paketleme fişi"}</span><PrintNow /></div>
      {orders.length ? orders.map((o) => {
        const a = o.shippingAddress as Record<string, string>;
        const billing = (o.billing ?? {}) as { type?: string; fullName?: string; companyName?: string; taxOffice?: string; vkn?: string };
        return (
          <section key={o.id} className="lv-slip">
            <header>
              <img src={brand.logoDesktop} alt={brand.logoAlt} />
              <div className="doc">
                <small>{withPrice ? "SİPARİŞ ÇIKTISI" : "PAKETLEME FİŞİ"}</small>
                <h1>{o.number}</h1>
                <span>{o.placedAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "long", timeStyle: "short" })}</span>
                {o.isTest ? <div><span className="test">TEST SİPARİŞİ</span></div> : null}
              </div>
            </header>
            <div className="cols">
              <div><h2>Teslimat</h2><strong>{a.fullName}</strong><br />{a.phone}<br />{a.line}<br />{a.district} / {a.city}{a.postalCode ? ` ${a.postalCode}` : ""}</div>
              <div><h2>Fatura</h2>{billing.type === "CORPORATE" ? <><strong>{billing.companyName}</strong><br />{billing.taxOffice} · {billing.vkn}</> : <strong>{billing.fullName ?? a.fullName}</strong>}<br />{o.customer.email}</div>
              <div><h2>Gönderen</h2><strong>{company.legalName || brand.name}</strong><br />{company.address || <span className="missing lv-noprint">Adres girilmedi (Yetkiler ve ayarlar → Şirket bilgileri)</span>}{company.phone ? <><br />{company.phone}</> : null}{company.email ? <><br />{company.email}</> : null}</div>
            </div>
            <table>
              <thead><tr><th /><th /><th>Ürün</th><th>SKU</th><th className="qty">Adet</th>{withPrice ? <th>Tutar</th> : null}</tr></thead>
              <tbody>{o.items.map((i) => (
                <tr key={i.id}><td className="box"><span /></td><td style={{ width: 52 }}>{i.imageUrl ? <img src={i.imageUrl} alt="" /> : null}</td><td><strong>{i.productName}</strong>{i.variantName !== "Standart" ? <><br /><small>{i.variantName}</small></> : null}</td><td>{i.sku}</td><td className="qty">{i.quantity}</td>{withPrice ? <td>{formatTRY(i.lineTotalKurus)}</td> : null}</tr>
              ))}</tbody>
            </table>
            <div className="sum"><span>Toplam {o.items.reduce((n, i) => n + i.quantity, 0)} ürün · {o.items.length} kalem</span>{withPrice ? <span>Kargo {formatTRY(o.shippingKurus)} · <strong style={{ color: "#22221f" }}>Toplam {formatTRY(o.totalKurus)}</strong></span> : null}</div>
            {o.note ? <div className="note"><strong>Müşteri notu:</strong> {o.note}</div> : null}
            <div className="sign"><div>Hazırlayan</div><div>Kontrol eden</div></div>
            <footer><i>{brand.tagline}</i><span>Bizi tercih ettiğiniz için teşekkür ederiz.</span></footer>
          </section>
        );
      }) : <p>Yazdırılacak sipariş bulunamadı.</p>}
    </div>
  );
}
