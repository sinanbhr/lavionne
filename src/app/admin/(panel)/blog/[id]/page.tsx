import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { siteUrl } from "@/lib/env";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, type SP } from "@/components/admin/ui";
import { savePost } from "../actions";

const dt = (d: Date | null) => (d ? new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 16) : "");

export default async function EditPost({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireStaffPage("content");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const p = await db.blogPost.findUnique({ where: { id }, include: { cover: true } });
  if (!p) notFound();
  const products = await db.product.findMany({ where: { status: "PUBLISHED" }, orderBy: { name: "asc" } });
  const title = p.seoTitle || p.title;
  const desc = p.seoDesc || p.excerpt || "";
  return (
    <>
      <AdminHeader title={p.title} sp={sp} />
      <p className="small" style={{ marginTop: 8 }}><Link href="/admin/blog">← Yazılar</Link> · <a href={`/blog/${p.slug}`} target="_blank" rel="noreferrer">Önizle ↗</a></p>
      <Panel title="Yazı">
        <form className="vform" action={savePost}>
          <input type="hidden" name="_back" value={`/admin/blog/${p.id}`} /><input type="hidden" name="id" value={p.id} />
          <label>Başlık (H1)<input name="title" defaultValue={p.title} required /></label>
          <div className="row3">
            <label>Türkçe URL<input name="slug" defaultValue={p.slug} /></label>
            <label>Kategori<input name="category" defaultValue={p.category ?? ""} placeholder="Yaşam, Bakım…" /></label>
            <label>Yazar<input name="author" defaultValue={p.author ?? ""} /></label>
          </div>
          <div className="row2">
            <label>Durum<select name="status" defaultValue={p.status}><option value="DRAFT">Taslak</option><option value="PUBLISHED">Yayında</option><option value="SCHEDULED">Zamanlanmış</option><option value="ARCHIVED">Arşiv</option></select></label>
            <label>Yayın tarihi<input type="datetime-local" name="publishAt" defaultValue={dt(p.publishAt)} /></label>
          </div>
          <label>Özet<textarea name="excerpt" defaultValue={p.excerpt ?? ""} maxLength={300} /></label>
          <label>İçerik (## alt başlık, **kalın**, - liste, [bağlantı](/urunler))<textarea name="body" defaultValue={p.body} style={{ minHeight: 320, fontFamily: "ui-monospace, monospace" }} /></label>
          <div className="row2">
            <label>Kapak görseli{p.cover ? <img src={p.cover.url} alt="" style={{ width: 120, borderRadius: 8 }} /> : null}<input type="file" name="cover" accept="image/jpeg,image/png,image/webp" /></label>
            <label>Kapak alt metni<input name="coverAlt" defaultValue={p.coverAlt ?? ""} /></label>
          </div>
          <label>İlgili ürünler<select name="relatedProductIds" multiple defaultValue={p.relatedProductIds} style={{ minHeight: 110 }}>{products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <div className="row3">
            <label>SEO başlığı<input name="seoTitle" defaultValue={p.seoTitle ?? ""} maxLength={70} /></label>
            <label>Meta açıklama<input name="seoDesc" defaultValue={p.seoDesc ?? ""} maxLength={170} /></label>
            <label>Odak anahtar kelime<input name="focusKeyword" defaultValue={p.focusKeyword ?? ""} /></label>
          </div>
          <label className="check"><input type="checkbox" name="noindex" defaultChecked={p.noindex} /> noindex</label>
          <button className="btn">Kaydet</button>
        </form>
      </Panel>
      <Panel title="Google arama önizlemesi">
        <div className="snippet"><small>{siteUrl()}/blog/{p.slug}</small><strong>{title.length > 60 ? title.slice(0, 57) + "…" : title}</strong><p>{desc.length > 160 ? desc.slice(0, 157) + "…" : desc || "Meta açıklama yok — özet veya meta açıklama ekleyin."}</p></div>
        <p className="small muted">Başlık {title.length} karakter · açıklama {desc.length} karakter{p.focusKeyword ? ` · odak kelime başlıkta ${title.toLocaleLowerCase("tr").includes(p.focusKeyword.toLocaleLowerCase("tr")) ? "var" : "yok"}` : ""}</p>
      </Panel>
    </>
  );
}
