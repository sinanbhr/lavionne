import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { createPost } from "./actions";

const L = { DRAFT: "Taslak", PUBLISHED: "Yayında", SCHEDULED: "Zamanlandı", ARCHIVED: "Arşiv" } as const;

export default async function Blog({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("content");
  const sp = await searchParams;
  const [posts, pages] = await Promise.all([db.blogPost.findMany({ orderBy: { updatedAt: "desc" } }), db.page.findMany({ orderBy: { title: "asc" } })]);
  return (
    <>
      <AdminHeader title="Blog / Journal" sp={sp} />
      <Panel title="Yeni yazı">
        <form className="btnrow" action={createPost}>
          <input type="hidden" name="_back" value="/admin/blog" />
          <input name="title" placeholder="Yazı başlığı" aria-label="Yazı başlığı" required style={{ flex: 1, minHeight: 42, border: "1px solid #ddd", borderRadius: 8, padding: "0 10px" }} />
          <button className="mini primary">Taslak oluştur</button>
        </form>
      </Panel>
      <Panel title="Yazılar">
        <Table head={["Başlık", "URL", "Kategori", "Durum", "Güncellendi", ""]} rows={posts.map((p) => [
          <span key="t"><strong>{p.title}</strong>{p.isDemo ? <> <Pill>DEMO</Pill></> : null}</span>, `/blog/${p.slug}`, p.category ?? "—",
          <Pill key="s" tone={p.status === "PUBLISHED" ? "ok" : undefined}>{L[p.status]}</Pill>, p.updatedAt.toLocaleDateString("tr-TR"),
          <Link key="e" className="mini" href={`/admin/blog/${p.id}`}>Düzenle</Link>,
        ])} />
      </Panel>
      <Panel title="Sayfalar ve yasal metinler">
        <Table head={["Sayfa", "Sürüm", "Durum", ""]} rows={pages.map((p) => [p.title, p.version, p.legalDraft ? <Pill key="d" tone="bad">Hukuk onayı bekliyor</Pill> : <Pill key="d" tone="ok">Onaylı</Pill>, <Link key="e" className="mini" href={`/admin/blog/sayfa/${p.id}`}>Düzenle</Link>])} />
      </Panel>
    </>
  );
}
