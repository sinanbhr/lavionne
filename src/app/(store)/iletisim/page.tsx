import Link from "next/link";
import { getSetting } from "@/lib/settings";
import { pageMeta } from "@/lib/seo";
import { Breadcrumb } from "@/components/store/Listing";

export const dynamic = "force-dynamic";
export const metadata = pageMeta({ title: "İletişim", description: "LA VIONNE iletişim bilgileri: adres, telefon ve e-posta.", path: "/iletisim" });

export default async function ContactPage() {
  const c = await getSetting("company");
  const rows: [string, React.ReactNode][] = [];
  if (c.legalName) rows.push(["Ünvan", c.legalName]);
  if (c.address && c.showAddress !== false) rows.push(["Adres", c.address]);
  if (c.phone) rows.push(["Telefon", <a key="t" href={`tel:${c.phone.replace(/[^+\d]/g, "")}`}>{c.phone}</a>]);
  if (c.email) rows.push(["E-posta", <a key="e" href={`mailto:${c.email}`}>{c.email}</a>]);
  if (c.kep) rows.push(["KEP", c.kep]);
  if (c.taxNo) rows.push(["Vergi dairesi / VKN", `${c.taxOffice ? `${c.taxOffice} · ` : ""}${c.taxNo}`]);
  if (c.mersis) rows.push(["MERSİS no", c.mersis]);
  return (
    <div className="wrap lv-page">
      <Breadcrumb items={[{ name: "Ana sayfa", href: "/" }, { name: "İletişim" }]} />
      <h1 style={{ marginTop: 16 }}>İletişim</h1>
      <p className="muted" style={{ marginTop: 10, maxWidth: 640, lineHeight: 1.7 }}>Siparişleriniz, ürünlerimiz veya iade talepleriniz için bize aşağıdaki kanallardan ulaşabilirsiniz. Sipariş durumunu <Link href="/siparis-takibi">sipariş takibi</Link> sayfasından da görebilirsiniz.</p>
      {rows.length ? (
        <dl className="lv-contact-card">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      ) : <p className="demoNote" style={{ marginTop: 20 }}>İletişim bilgileri henüz girilmedi.</p>}
    </div>
  );
}
