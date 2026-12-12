import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { bestSellers } from "@/lib/services/catalog";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { saveFeatured, saveHome } from "./actions";

export default async function Showcase({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("catalog");
  const sp = await searchParams;
  const home = (await db.homeSettings.findUnique({ where: { id: 1 } })) ?? { featuredTitle: "Öne çıkanlar.", showBest: true, bestDays: 30 };
  const products = await db.product.findMany({ where: { status: "PUBLISHED", archivedAt: null }, orderBy: [{ featured: "desc" }, { featuredOrder: "asc" }, { name: "asc" }], include: { images: { take: 1, orderBy: { sortOrder: "asc" }, include: { media: true } } } });
  const best = await bestSellers(home.bestDays, 8);
  return (
    <>
      <AdminHeader title="Ana sayfa vitrini" sp={sp} desc="Öne çıkan ürünler manuel seçilir ve sıralanır. Çok satanlar teslim edilmiş siparişlerden (iadeler düşülerek) otomatik hesaplanır." />
      <Panel title="Bölüm ayarları">
        <form className="vform" action={saveHome}>
          <input type="hidden" name="_back" value="/admin/vitrin" />
          <div className="row3">
            <label>Öne çıkanlar başlığı<input name="featuredTitle" defaultValue={home.featuredTitle} /></label>
            <label>Çok satanlar dönemi<select name="bestDays" defaultValue={home.bestDays}><option value={7}>Son 7 gün</option><option value={30}>Son 30 gün</option><option value={90}>Son 90 gün</option><option value={365}>Son 365 gün</option></select></label>
            <label className="check" style={{ alignSelf: "end" }}><input type="checkbox" name="showBest" defaultChecked={home.showBest} /> Çok satanlar bölümünü göster</label>
          </div>
          <button className="mini primary">Kaydet</button>
        </form>
      </Panel>
      <Panel title="Öne çıkan ürünler">
        <form action={saveFeatured}>
          <input type="hidden" name="_back" value="/admin/vitrin" />
          <Table head={["Ürün", "Öne çıkar", "Sıra"]} rows={products.map((p) => [
            <div className="tableproduct" key="p">{p.images[0] ? <img src={p.images[0].media.url} alt="" /> : null}<strong>{p.name}</strong><input type="hidden" name="productId" value={p.id} /></div>,
            <label className="check" key="f"><input type="checkbox" name={`f_${p.id}`} defaultChecked={p.featured} /> Vitrinde</label>,
            <input key="o" type="number" name={`o_${p.id}`} defaultValue={p.featuredOrder} aria-label="Sıra" style={{ width: 80, minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} />,
          ])} empty="Yayında ürün yok." />
          <button className="mini primary" style={{ marginTop: 12 }}>Vitrini kaydet</button>
        </form>
      </Panel>
      <Panel title={`Çok satanlar önizleme (son ${home.bestDays} gün)`}>
        <Table head={["Ürün", "Net satış adedi"]} rows={best.map((b) => [b.name, <Pill key="q">{b.sold}</Pill>])} empty="Bu dönemde teslim edilmiş satış yok. Çok satanlar bölümü mağazada boşken gizlenir." />
      </Panel>
    </>
  );
}
