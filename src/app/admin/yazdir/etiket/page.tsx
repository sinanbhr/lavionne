import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { getSetting } from "@/lib/settings";
import { siteUrl } from "@/lib/env";
import { audit } from "@/lib/audit";
import { CARRIER_LABELS, code128Svg, qrSvg, totalWeightGr } from "@/lib/labels";
import { PrintNow } from "@/components/admin/OrderBulk";

export const dynamic = "force-dynamic";

/**
 * Kargo etiketi (10×15 cm termal veya A4'e 2 etiket). Kargo firması API'si bağlanana kadar elle kullanılır;
 * firma API'si etiket döndürdüğünde (Shipment.labelUrl) bağlantısı ayrıca gösterilir.
 */
export default async function ShippingLabels({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { staff } = await requireStaffPage("orders");
  const sp = await searchParams;
  const ids = ([] as string[]).concat(sp.id ?? []).slice(0, 100);
  const a4 = sp.boyut === "a4";
  const fragile = sp.kirilacak !== "0";
  const [orders, brand, company, shipping] = await Promise.all([
    db.order.findMany({
      where: { id: { in: ids } }, orderBy: { placedAt: "asc" },
      include: { items: true, shipments: { where: { isReturn: false }, orderBy: { createdAt: "desc" }, take: 1 } },
    }),
    getSetting("brand"), getSetting("company"), getSetting("shipping"),
  ]);
  const variants = await db.productVariant.findMany({ where: { id: { in: orders.flatMap((o) => o.items.map((i) => i.variantId)) } }, select: { id: true, weightGr: true } });
  const w = new Map(variants.map((v) => [v.id, v.weightGr]));
  await audit({ staffId: staff.id, action: "order.print_label", entity: "Order", after: { count: orders.length, ids: orders.map((o) => o.number) } });
  const q = (extra: Record<string, string>) => `?${new URLSearchParams([...ids.map((i) => ["id", i]), ...Object.entries({ boyut: a4 ? "a4" : "termal", kirilacak: fragile ? "1" : "0", ...extra })])}`;
  const missingSender = !company.address || !company.phone;

  return (
    <div className={`lv-labels ${a4 ? "a4" : "termal"}`}>
      <style>{`
        body{background:#e9e7e1;margin:0}
        .lv-labels{font-family:Arial,Helvetica,sans-serif;color:#000;padding:20px}
        .lv-lbar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between;max-width:900px;margin:0 auto 16px;font-size:13px;background:#faf9f6;border:1px solid #d8d4c9;border-radius:12px;padding:12px 14px}
        .lv-lbar a{font-weight:600;text-decoration:underline}
        .lv-lbar .warn{color:#8a2d1c;width:100%}
        .lv-sheet{display:flex;flex-wrap:wrap;gap:16px;justify-content:center}
        .lv-label{width:100mm;height:150mm;box-sizing:border-box;background:#fff;border:1px solid #000;padding:4mm;display:flex;flex-direction:column;gap:2.5mm;overflow:hidden;page-break-inside:avoid;break-inside:avoid}
        .lv-label .top{display:flex;justify-content:space-between;align-items:center;border-bottom:1.5px solid #000;padding-bottom:2mm}
        .lv-label img{object-fit:contain}.lv-label .top img{height:7mm!important;width:auto!important;max-width:45mm;display:block}
        .lv-label .carrier{font-weight:800;font-size:13pt;letter-spacing:.02em;text-align:right}
        .lv-label .carrier input{width:34mm;border:0;border-bottom:1px solid #000;font:inherit;font-size:10pt;text-align:right}
        .lv-label h3{margin:0 0 1mm;font-size:7pt;letter-spacing:.14em;font-weight:700}
        .lv-label .from{font-size:7.5pt;line-height:1.35}
        .lv-label .to{border:1.5px solid #000;padding:2.5mm;font-size:10pt;line-height:1.35;flex:1;min-height:0}
        .lv-label .to .name{font-size:14pt;font-weight:800}
        .lv-label .to .city{font-size:15pt;font-weight:800;text-transform:uppercase;margin-top:1.5mm}
        .lv-label .bc{text-align:center}
        .lv-label .bc svg{width:100%;height:15mm;display:block}
        .lv-label .bc div{font:700 11pt monospace;letter-spacing:.12em;margin-top:1mm}
        .lv-label .bottom{display:grid;grid-template-columns:24mm 1fr;gap:3mm;align-items:start}
        .lv-label .bottom svg{width:24mm;height:24mm;display:block}
        .lv-label dl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:.6mm 2mm;font-size:8pt}
        .lv-label dt{font-weight:700}.lv-label dd{margin:0}
        .lv-label dd input{width:16mm;border:0;border-bottom:1px solid #000;font:inherit;padding:0}
        .lv-label .flags{display:flex;gap:2mm;flex-wrap:wrap}
        .lv-label .flag{border:1.5px solid #000;padding:.8mm 2mm;font-size:8pt;font-weight:800;letter-spacing:.06em}
        .lv-label .flag.inv{background:#000;color:#fff}
        .a4 .lv-sheet{display:grid;grid-template-columns:repeat(2,100mm);gap:6mm;justify-content:center}
        @media print{
          body{background:#fff}.lv-labels{padding:0}.lv-lbar{display:none}
          .lv-label{border:0}
          .termal .lv-sheet{display:block}.termal .lv-label+.lv-label{page-break-before:always;break-before:page}
          .a4 .lv-label{border:1px dashed #999}
          input{border:0!important}
        }
        @page{${a4 ? "size:A4;margin:8mm" : "size:100mm 150mm;margin:0"}}
      `}</style>
      <div className="lv-lbar lv-noprint">
        <span>{orders.length} etiket · {a4 ? "A4 kâğıt (sayfada 2)" : "10×15 cm termal etiket"}</span>
        <span style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
          <a href={q({ boyut: a4 ? "termal" : "a4" })}>{a4 ? "10×15 termal" : "A4 kâğıda yazdır"}</a>
          <a href={q({ kirilacak: fragile ? "0" : "1" })}>{fragile ? "\"Kırılabilir\" uyarısını kaldır" : "\"Kırılabilir\" uyarısı ekle"}</a>
          <PrintNow />
        </span>
        <span style={{ width: "100%", color: "#5a584f" }}>Desi ve koli sayısını yazdırmadan önce etiketin üzerine yazabilirsiniz. Ağırlık, ürünlerde girilmişse otomatik hesaplanır.</span>
        {missingSender ? <span className="warn">Gönderici adresi/telefonu eksik: Yetkiler ve ayarlar → Şirket bilgileri.</span> : null}
      </div>
      <div className="lv-sheet">
        {orders.length ? orders.map((o) => {
          const a = o.shippingAddress as Record<string, string>;
          const sh = o.shipments[0];
          const carrier = (CARRIER_LABELS[sh?.carrier ?? shipping.carrier] ?? sh?.carrier ?? "").toLocaleUpperCase("tr-TR");
          const code = sh?.trackingNo && /^[A-Za-z0-9-]{4,40}$/.test(sh.trackingNo) ? sh.trackingNo : o.number;
          const gr = totalWeightGr(o.items.map((i) => ({ quantity: i.quantity, weightGr: w.get(i.variantId) ?? null })));
          const pieces = o.items.reduce((s, i) => s + i.quantity, 0);
          return (
            <section key={o.id} className="lv-label" aria-label={`${o.number} kargo etiketi`}>
              <div className="top">
                <img src={brand.logoDesktop} alt={brand.logoAlt} />
                <div className="carrier">{carrier || <input aria-label="Kargo firması" placeholder="Kargo firması" />}</div>
              </div>
              <div className="from">
                <h3>GÖNDERİCİ</h3>
                <strong>{company.legalName || brand.name}</strong><br />
                {company.address || "[Adres: Şirket bilgileri]"}<br />
                Tel: {company.phone || "[Telefon]"}
              </div>
              <div className="to">
                <h3>ALICI</h3>
                <div className="name">{a.fullName}</div>
                <div>Tel: {a.phone}</div>
                <div style={{ marginTop: "1.5mm" }}>{a.line}</div>
                <div className="city">{a.district} / {a.city}{a.postalCode ? ` · ${a.postalCode}` : ""}</div>
              </div>
              <div className="bc">
                <div dangerouslySetInnerHTML={{ __html: code128Svg(code) }} />
                <div>{code}</div>
              </div>
              <div className="bottom">
                <div dangerouslySetInnerHTML={{ __html: qrSvg(`${siteUrl()}/admin/siparisler/${o.id}`) }} />
                <div style={{ display: "grid", gap: "2mm" }}>
                  <dl>
                    <dt>Sipariş</dt><dd>{o.number}</dd>
                    {sh?.trackingNo ? <><dt>Takip no</dt><dd>{sh.trackingNo}</dd></> : null}
                    <dt>Tarih</dt><dd>{o.placedAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}</dd>
                    <dt>Ürün adedi</dt><dd>{pieces}</dd>
                    <dt>Ağırlık</dt><dd>{gr != null ? `${(gr / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 2 })} kg` : <input aria-label="Ağırlık (kg)" placeholder="kg" />}</dd>
                    <dt>Desi</dt><dd><input aria-label="Desi" placeholder="desi" /></dd>
                    <dt>Koli</dt><dd><input aria-label="Koli" defaultValue="1/1" /></dd>
                    <dt>Ödeme</dt><dd>Gönderici ödemeli</dd>
                  </dl>
                  <div className="flags">
                    {fragile ? <span className="flag inv">KIRILABİLİR</span> : null}
                    {o.isTest ? <span className="flag">TEST</span> : null}
                  </div>
                </div>
              </div>
            </section>
          );
        }) : <p>Yazdırılacak sipariş bulunamadı.</p>}
      </div>
      {orders.some((o) => o.shipments[0]?.labelUrl) ? <p className="lv-noprint" style={{ textAlign: "center" }}>Kargo firmasının kendi etiketi de var: sipariş sayfasından açın.</p> : null}
    </div>
  );
}
