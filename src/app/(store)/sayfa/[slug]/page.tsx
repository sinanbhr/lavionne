import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { pageMeta } from "@/lib/seo";
import { RichText } from "@/components/store/RichText";
import { Breadcrumb } from "@/components/store/Listing";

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
  return (
    <div className="wrap lv-page">
      <Breadcrumb items={[{ name: "Ana sayfa", href: "/" }, { name: p.title }]} />
      <h1 style={{ marginTop: 16 }}>{p.title}</h1>
      <p className="small muted">Sürüm: {p.version} · Son güncelleme: {p.updatedAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}</p>
      {p.legalDraft ? <p className="demoNote">Bu metin taslaktır; hukuki onay sonrası yayınlanacak nihai sürümle değiştirilecektir.</p> : null}
      <RichText source={p.body} />
    </div>
  );
}
