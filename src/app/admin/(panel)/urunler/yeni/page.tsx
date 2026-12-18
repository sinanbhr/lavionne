import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, type SP } from "@/components/admin/ui";
import { createProduct } from "../actions";

export default async function NewProduct({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("catalog");
  const sp = await searchParams;
  const cats = await db.category.findMany({ where: { archivedAt: null }, orderBy: { sortOrder: "asc" } });
  return (
    <>
      <AdminHeader title="Yeni ürün" sp={sp} />
      <Panel title="Temel bilgiler">
        <form className="vform" action={createProduct}>
          <input type="hidden" name="_back" value="/admin/urunler/yeni" />
          <label>Ürün adı<input name="name" required /></label>
          <label>Türkçe URL (boş bırakılırsa addan üretilir)<input name="slug" placeholder="dekoratif-sutun-mum" /></label>
          <label>Kategori<select name="categoryId"><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <div className="row3">
            <label>SKU<input name="sku" required /></label>
            <label>Barkod<input name="barcode" /></label>
            <label>KDV oranı (baz puan)<input name="taxRateBps" type="number" defaultValue={2000} /><span className="hint">2000 = %20 · mali müşavir onayı gerekir</span></label>
          </div>
          <div className="row3">
            <label>Satış fiyatı (₺, KDV dahil)<input name="price" required inputMode="decimal" placeholder="690,00" /></label>
            <label>Maliyet (₺)<input name="cost" inputMode="decimal" /></label>
            <label>Başlangıç stoğu<input name="stock" type="number" min={0} defaultValue={0} /></label>
          </div>
          <button className="btn">Taslak oluştur</button>
        </form>
      </Panel>
    </>
  );
}
