import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageMeta } from "@/lib/seo";
import { RichText } from "@/components/store/RichText";
import { Breadcrumb } from "@/components/store/Listing";
import { getSetting } from "@/lib/settings";

const SELLER_PAGES = new Set(["kvkk", "gizlilik", "mesafeli-satis", "on-bilgilendirme", "teslimat-iade"]);

type P = Promise<{ slug: string }>;
const load = (slug: string) => db.page.findFirst({ where: { slug, status: "PUBLISHED" } });

export async function generateMetadata({ params }: { params: P }) {
  const p = await load((await params).slug);
  if (!p) return {};
  return pageMeta({ title: p.seoTitle ?? p.title, description: p.seoDesc, path: `/sayfa/${p.slug}`, noindex: p.noindex || p.legalDraft });
}

export default async function LegalPage({ params }: { params: P }) {
  const p = await load((await params).slug);
  if (!p) notFound();
  const c = SELLER_PAGES.has(p.key ?? "") ? await getSetting("company") : null;
  const seller = c && (c.legalName || c.address) ? [
    c.legalName && `Ünvan: ${c.legalName}`, c.address && `Adres: ${c.address}`, c.phone && `Telefon: ${c.phone}`, c.email && `E-posta: ${c.email}`,
    c.kep && `KEP: ${c.kep}`, c.taxNo && `Vergi dairesi / VKN: ${c.taxOffice ? `${c.taxOffice} · ` : ""}${c.taxNo}`, c.mersis && `MERSİS: ${c.mersis}`,
  ].filter(Boolean) as string[] : null;
  const hasSlot = /\[(Satıcı bilgileri|Şirket unvanı, MERSİS no ve adres[^\]]*)\]/.test(p.body);
  // Taslaktaki yer tutucular şirket bilgileriyle doldurulur
  const body = seller ? p.body.replace(/\[(Satıcı bilgileri|Şirket unvanı, MERSİS no ve adres[^\]]*)\]/g, seller.join("\n\n")).replace(/\[iletişim adresi\]/g, c!.email || c!.address) : p.body;
  return (
    <div className="wrap lv-page">
      <Breadcrumb items={[{ name: "Ana sayfa", href: "/" }, { name: p.title }]} />
      <h1 style={{ marginTop: 16 }}>{p.title}</h1>
      <p className="small muted">Sürüm: {p.version} · Son güncelleme: {p.updatedAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}</p>
      {p.legalDraft ? <p className="demoNote">Bu metin taslaktır; hukuki onay sonrası yayınlanacak nihai sürümle değiştirilecektir.</p> : null}
      {seller && !hasSlot ? (
        <dl className="lv-contact-card" style={{ marginBottom: 22 }}>
          <div><dt>Satıcı / veri sorumlusu</dt><dd>{seller.map((l) => <span key={l} style={{ display: "block" }}>{l}</span>)}</dd></div>
        </dl>
      ) : null}
      <RichText source={body} />
    </div>
  );
}
