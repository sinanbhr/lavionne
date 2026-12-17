import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { ImageField } from "@/components/admin/ImageField";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { archiveCategory, deleteCategory, saveCategory } from "./actions";
import type { Category } from "@prisma/client";

function CategoryForm({ c, all }: { c?: Category & { image?: { url: string } | null }; all: Category[] }) {
  return (
    <form className="vform" action={saveCategory}>
      <input type="hidden" name="_back" value="/admin/kategoriler" />
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      <div className="row3">
        <label>Ad<input name="name" defaultValue={c?.name} required /></label>
        <label>Türkçe URL<input name="slug" defaultValue={c?.slug} placeholder="otomatik" /></label>
        <label>Üst kategori<select name="parentId" defaultValue={c?.parentId ?? ""}><option value="">— (ana kategori)</option>{all.filter((x) => x.id !== c?.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
      </div>
      <label>Açıklama<textarea name="description" defaultValue={c?.description ?? ""} /></label>
      <div className="row3">
        <label>SEO başlığı<input name="seoTitle" defaultValue={c?.seoTitle ?? ""} maxLength={70} /></label>
        <label>Meta açıklama<input name="seoDesc" defaultValue={c?.seoDesc ?? ""} maxLength={170} /></label>
        <label>Sıra<input type="number" name="sortOrder" defaultValue={c?.sortOrder ?? 0} /></label>
      </div>
      <ImageField label="Kategori görseli" name="image" current={c?.image?.url} />
      <label className="check"><input type="checkbox" name="active" defaultChecked={c?.active ?? true} /> Mağazada göster</label>
      <label className="check"><input type="checkbox" name="noindex" defaultChecked={c?.noindex} /> noindex</label>
      <button className="mini primary">{c ? "Kaydet" : "Kategori oluştur"}</button>
    </form>
  );
}

export default async function Categories({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("catalog");
  const sp = await searchParams;
  const all = await db.category.findMany({ orderBy: [{ archivedAt: "asc" }, { sortOrder: "asc" }], include: { parent: true, image: true, _count: { select: { products: true } } } });
  const live = all.filter((c) => !c.archivedAt);
  const edit = sp.duzenle ? all.find((c) => c.id === sp.duzenle) : undefined;
  const delCat = sp.sil ? all.find((c) => c.id === sp.sil && c.archivedAt) : undefined;
  return (
    <>
      <AdminHeader title="Kategoriler" sp={sp} desc="Kategori URL'si değiştiğinde eski adres otomatik 301 ile yönlendirilir. Silmek yerine arşivleyin." />
      <Panel title="Kategori ağacı" actions={<a className="mini primary" href="/admin/kategoriler?yeni=1#form">+ Kategori ekle</a>}>
        <Table head={["Kategori", "URL", "Üst", "Ürün", "Durum", "İşlem"]} rows={all.map((c) => [
          <div className="tableproduct" key="n">{c.image ? <img src={c.image.url} alt="" /> : null}<strong>{c.name}</strong>{c.isDemo ? <Pill>DEMO</Pill> : null}</div>,
          <a key="u" href={`/koleksiyonlar/${c.slug}`} target="_blank" rel="noreferrer">/koleksiyonlar/{c.slug}</a>,
          c.parent?.name ?? "—", c._count.products,
          <Pill key="d" tone={c.archivedAt ? "bad" : c.active ? "ok" : undefined}>{c.archivedAt ? "Arşiv" : c.active ? "Aktif" : "Gizli"}</Pill>,
          <div className="btnrow" key="a">
            <a className="mini" href={`/admin/kategoriler?duzenle=${c.id}#form`}>Düzenle</a>
            <form action={archiveCategory}><input type="hidden" name="_back" value="/admin/kategoriler" /><input type="hidden" name="id" value={c.id} /><button className="mini" name="op" value={c.archivedAt ? "restore" : "archive"}>{c.archivedAt ? "Geri al" : "Arşivle"}</button></form>
            {c.archivedAt ? <a className="mini" href={`/admin/kategoriler?sil=${c.id}#sil`}>Kalıcı sil</a> : null}
          </div>,
        ])} />
      </Panel>
      {delCat ? (
        <div id="sil"><Panel title={`Kalıcı sil: ${delCat.name}`}>
          <p className="small">Bu kategori ve adresi (/koleksiyonlar/{delCat.slug}) kalıcı olarak silinir, geri alınamaz. Bağlı ürün veya alt kategori varsa silme yapılmaz.</p>
          <div className="btnrow">
            <form action={deleteCategory}><input type="hidden" name="_back" value="/admin/kategoriler" /><input type="hidden" name="id" value={delCat.id} /><button className="mini primary">Evet, kalıcı sil</button></form>
            <a className="mini" href="/admin/kategoriler">Vazgeç</a>
          </div>
        </Panel></div>
      ) : null}
      {edit || sp.yeni ? <div id="form"><Panel title={edit ? `Düzenle: ${edit.name}` : "Yeni kategori"}><CategoryForm c={edit} all={live} /></Panel></div> : null}
    </>
  );
}
