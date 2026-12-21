import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, type SP } from "@/components/admin/ui";
import { savePage } from "./actions";
import { StoryPanel } from "./StoryPanel";

export default async function EditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireStaffPage("content");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const p = await db.page.findUnique({ where: { id } });
  if (!p) notFound();
  const url = p.key === "hikayemiz" ? "/hikayemiz" : `/sayfa/${p.slug}`;
  return (
    <>
      <AdminHeader title={p.title} sp={sp} />
      <p className="small" style={{ marginTop: 8 }}><Link href="/admin/blog">← İçerik</Link> · <a href={url} target="_blank" rel="noreferrer">{url} ↗︎</a></p>
      {p.legalDraft ? <div className="admin-flash err" role="note">Bu metin hukuk onayı bekleyen TASLAKTIR. Avukat/KVKK danışmanı onayından sonra “taslak” işaretini kaldırıp yeni sürüm adı verin.</div> : null}
      <Panel title="Sayfa">
        <form className="vform" action={savePage}>
          <input type="hidden" name="_back" value={`/admin/blog/sayfa/${p.id}`} /><input type="hidden" name="id" value={p.id} />
          <div className="row3"><label>Başlık<input name="title" defaultValue={p.title} /></label><label>Sürüm<input name="version" defaultValue={p.version} /></label><label>Durum<select name="status" defaultValue={p.status}><option value="DRAFT">Taslak</option><option value="PUBLISHED">Yayında</option></select></label></div>
          <label>İçerik<textarea name="body" defaultValue={p.body} style={{ minHeight: 360, fontFamily: "ui-monospace, monospace" }} /></label>
          <div className="row2"><label>SEO başlığı<input name="seoTitle" defaultValue={p.seoTitle ?? ""} /></label><label>Meta açıklama<input name="seoDesc" defaultValue={p.seoDesc ?? ""} /></label></div>
          <label className="check"><input type="checkbox" name="legalDraft" defaultChecked={p.legalDraft} /> Hukuk onayı bekleyen taslak</label>
          <label className="check"><input type="checkbox" name="noindex" defaultChecked={p.noindex} /> noindex</label>
          <button className="btn">Kaydet</button>
        </form>
      </Panel>
      {p.key === "hikayemiz" ? <StoryPanel back={`/admin/blog/sayfa/${p.id}`} /> : null}
    </>
  );
}
