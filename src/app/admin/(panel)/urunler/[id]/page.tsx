import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { kurusToInput } from "@/lib/admin-action";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { adjustStock, saveProduct, saveVariant, updateImage, uploadImage } from "../actions";

function Back({ to }: { to: string }) { return <input type="hidden" name="_back" value={to} />; }
const dt = (d: Date | null) => (d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

export default async function EditProduct({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireStaffPage("catalog");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const p = await db.product.findUnique({ where: { id }, include: { images: { orderBy: { sortOrder: "asc" }, include: { media: true } }, variants: { orderBy: { sortOrder: "asc" }, include: { movements: { orderBy: { createdAt: "desc" }, take: 8 } } } } });
  if (!p) notFound();
  const cats = await db.category.findMany({ where: { archivedAt: null }, orderBy: { sortOrder: "asc" } });
  const back = `/admin/urunler/${p.id}`;
  return (
    <>
      <AdminHeader title={p.name} sp={sp} />
      <p style={{ marginTop: 8 }} className="small"><Link href="/admin/urunler">← Ürünler</Link> · <a href={`/urun/${p.slug}`} target="_blank" rel="noreferrer">/urun/{p.slug} ↗</a> {p.isDemo ? <Pill>DEMO</Pill> : null}</p>
      <Panel title="Ürün bilgileri ve yayın">
        <form className="vform" action={saveProduct}>
          <Back to={back} /><input type="hidden" name="id" value={p.id} />
          <label>Ürün adı (H1)<input name="name" defaultValue={p.name} required /></label>
          <div className="row2">
            <label>Türkçe URL<input name="slug" defaultValue={p.slug} /><span className="hint">Değiştirirseniz eski adres otomatik 301 ile yönlenir.</span></label>
            <label>Kategori<select name="categoryId" defaultValue={p.categoryId ?? ""}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          </div>
          <div className="row3">
            <label>Yayın durumu<select name="status" defaultValue={p.status}><option value="DRAFT">Taslak</option><option value="PUBLISHED">Yayında</option><option value="SCHEDULED">Zamanlanmış</option><option value="ARCHIVED">Arşiv (satıştan kaldır)</option></select></label>
            <label>Yayın tarihi<input type="datetime-local" name="publishAt" defaultValue={dt(p.publishAt)} /></label>
            <label>KDV (baz puan)<input type="number" name="taxRateBps" defaultValue={p.taxRateBps} /></label>
          </div>
          <label>Kısa açıklama<textarea name="shortDesc" defaultValue={p.shortDesc ?? ""} maxLength={300} /></label>
          <label>Açıklama<textarea name="description" defaultValue={p.description ?? ""} style={{ minHeight: 160 }} /></label>
          <div className="row2">
            <label>Kullanım ve bakım<textarea name="careInfo" defaultValue={p.careInfo ?? ""} /></label>
            <label>Teslimat bilgisi<textarea name="deliveryInfo" defaultValue={p.deliveryInfo ?? ""} /></label>
          </div>
          <div className="row2">
            <label>SEO başlığı<input name="seoTitle" defaultValue={p.seoTitle ?? ""} maxLength={70} /><span className="hint">Boşsa ürün adı kullanılır · önerilen ≤ 60 karakter</span></label>
            <label>Meta açıklama<input name="seoDesc" defaultValue={p.seoDesc ?? ""} maxLength={170} /><span className="hint">Önerilen 120–160 karakter</span></label>
          </div>
          <label className="check"><input type="checkbox" name="featured" defaultChecked={p.featured} /> Ana sayfa “Öne çıkanlar” bölümünde göster</label>
          <label className="check"><input type="checkbox" name="noindex" defaultChecked={p.noindex} /> Arama motorlarında indeksleme (noindex)</label>
          <button className="btn">Kaydet</button>
        </form>
      </Panel>
      <Panel title="Görseller">
        <div className="picklist">
          {p.images.map((im, i) => (
            <div className="pick" key={im.id}>
              <label><img src={im.media.url} alt="" /><span>{i === 0 ? "Kapak" : `Görsel ${i + 1}`}<small>{im.media.width}×{im.media.height} · {Math.round(im.media.sizeBytes / 1024)} KB</small></span></label>
              <form action={updateImage} className="btnrow" style={{ flex: 1 }}>
                <Back to={back} /><input type="hidden" name="imageId" value={im.id} />
                <input name="alt" defaultValue={im.alt} aria-label="Alt metin" style={{ flex: 1, minWidth: 160, minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} />
                <button className="mini" name="op" value="alt">Alt kaydet</button>
                {i > 0 ? <button className="mini" name="op" value="first">Kapak yap</button> : null}
                <button className="mini" name="op" value="delete">Kaldır</button>
              </form>
            </div>
          ))}
        </div>
        <form className="vform" action={uploadImage}>
          <Back to={back} /><input type="hidden" name="productId" value={p.id} />
          <div className="row2"><label>Görsel (JPG, PNG, WebP · en fazla 8 MB)<input type="file" name="file" accept="image/jpeg,image/png,image/webp,image/avif" required /></label><label>Alt metin<input name="alt" required defaultValue={p.name} /></label></div>
          <button className="mini primary">Görsel yükle</button>
          <span className="hint">Görseller otomatik WebP&apos;ye dönüştürülür, EXIF verisi silinir.</span>
        </form>
      </Panel>
      <Panel title="Varyantlar, fiyat ve stok">
        {p.variants.map((v) => (
          <div className="review" key={v.id}>
            <form className="vform" action={saveVariant}>
              <Back to={back} /><input type="hidden" name="productId" value={p.id} /><input type="hidden" name="variantId" value={v.id} />
              <div className="row3">
                <label>Varyant adı<input name="name" defaultValue={v.name} /></label>
                <label>SKU<input name="sku" defaultValue={v.sku} required /></label>
                <label>Barkod<input name="barcode" defaultValue={v.barcode ?? ""} /></label>
              </div>
              <div className="row3">
                <label>Satış fiyatı (₺)<input name="price" defaultValue={kurusToInput(v.priceKurus)} required /></label>
                <label>İndirimli fiyat (₺)<input name="salePrice" defaultValue={kurusToInput(v.salePriceKurus)} /></label>
                <label>Maliyet (₺)<input name="cost" defaultValue={kurusToInput(v.costKurus)} /></label>
              </div>
              <div className="row3">
                <label>Kritik stok eşiği<input type="number" name="lowStockAt" defaultValue={v.lowStockAt} /></label>
                <label>Ağırlık (g)<input type="number" name="weightGr" defaultValue={v.weightGr ?? ""} /></label>
                <label>Sıra<input type="number" name="sortOrder" defaultValue={v.sortOrder} /></label>
              </div>
              <label className="check"><input type="checkbox" name="active" defaultChecked={v.active} /> Satışta</label>
              <button className="mini primary">Varyantı kaydet</button>
            </form>
            <p className="small">Stok: <strong>{v.stock}</strong> · Rezerve: {v.reserved} · Satılabilir: <strong>{v.stock - v.reserved}</strong></p>
            <form className="btnrow" action={adjustStock}>
              <Back to={back} /><input type="hidden" name="variantId" value={v.id} />
              <input name="delta" type="number" placeholder="+10 / -2" aria-label="Stok değişimi" style={{ width: 110, minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} />
              <input name="reason" placeholder="Açıklama (sayım, fire, tedarik…)" aria-label="Açıklama" style={{ flex: 1, minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} />
              <button className="mini">Stok hareketi ekle</button>
            </form>
            <Table head={["Tarih", "Tür", "Miktar", "Açıklama"]} rows={v.movements.map((m) => [m.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" }), m.type, m.quantity, m.reason ?? ""])} empty="Hareket yok." />
          </div>
        ))}
        <details>
          <summary className="mini" style={{ display: "inline-flex" }}>+ Yeni varyant (renk, ölçü, koku…)</summary>
          <form className="vform" action={saveVariant}>
            <Back to={back} /><input type="hidden" name="productId" value={p.id} />
            <div className="row3"><label>Varyant adı<input name="name" required placeholder="Fildişi / M" /></label><label>SKU<input name="sku" required /></label><label>Barkod<input name="barcode" /></label></div>
            <div className="row3"><label>Satış fiyatı (₺)<input name="price" required /></label><label>İndirimli fiyat (₺)<input name="salePrice" /></label><label>Başlangıç stoğu<input type="number" name="stock" defaultValue={0} /></label></div>
            <input type="hidden" name="lowStockAt" value="3" />
            <label className="check"><input type="checkbox" name="active" defaultChecked /> Satışta</label>
            <button className="mini primary">Varyant ekle</button>
          </form>
        </details>
      </Panel>
    </>
  );
}
