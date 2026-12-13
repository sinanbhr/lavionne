import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { kurusToInput } from "@/lib/admin-action";
import { ImageField } from "@/components/admin/ImageField";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { adjustStock, duplicateProduct, saveProduct, saveVariant, updateImage, uploadImage } from "../actions";
import { formatTRY } from "@/lib/money";
import { MOVEMENT_LABELS, marginOf, soldByProduct } from "@/lib/services/product-admin";

function Back({ to }: { to: string }) { return <input type="hidden" name="_back" value={to} />; }
const dt = (d: Date | null) => (d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

export default async function EditProduct({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireStaffPage("catalog");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const p = await db.product.findUnique({ where: { id }, include: { images: { orderBy: { sortOrder: "asc" }, include: { media: true } }, variants: { orderBy: { sortOrder: "asc" }, include: { movements: { orderBy: { createdAt: "desc" }, take: 8 } } } } });
  if (!p) notFound();
  const [cats, sold30, soldAll] = await Promise.all([
    db.category.findMany({ where: { archivedAt: null }, orderBy: { sortOrder: "asc" } }),
    soldByProduct([p.id], 30), soldByProduct([p.id], 3650),
  ]);
  const back = `/admin/urunler/${p.id}`;
  const act = p.variants.filter((v) => v.active);
  const avail = act.reduce((a, v) => a + v.stock - v.reserved, 0);
  const seoTitle = p.seoTitle ?? p.name;
  const checks: [boolean, string][] = [
    [p.images.length > 0, p.images.length ? `${p.images.length} görsel` : "En az bir görsel ekleyin (yayın için zorunlu)"],
    [p.images.every((i) => i.alt.trim().length >= 5), "Tüm görsellerde açıklayıcı alt metin"],
    [act.length > 0, act.length ? `${act.length} aktif varyant` : "Aktif varyant yok (yayın için zorunlu)"],
    [avail > 0, avail > 0 ? `Satılabilir stok: ${avail}` : "Stok yok — ürün sayfasında tükendi görünür"],
    [!!p.categoryId, p.categoryId ? "Kategori seçili" : "Kategori seçin"],
    [(p.description ?? "").length >= 150, `Açıklama ${(p.description ?? "").length} karakter (öneri ≥ 150)`],
    [seoTitle.length <= 60, `SEO başlığı ${seoTitle.length} karakter (öneri ≤ 60)`],
    [(p.seoDesc ?? "").length >= 120 && (p.seoDesc ?? "").length <= 160, `Meta açıklama ${(p.seoDesc ?? "").length} karakter (öneri 120–160)`],
    [p.variants.every((v) => v.costKurus != null), "Maliyet girildi (kârlılık raporu için)"],
  ];
  return (
    <>
      <AdminHeader title={p.name} sp={sp} />
      <div className="btnrow" style={{ marginTop: 10, alignItems: "center" }}>
        <Link className="mini" href="/admin/urunler">← Ürünler</Link>
        <Pill tone={p.status === "PUBLISHED" ? "ok" : undefined}>{({ DRAFT: "Taslak", PUBLISHED: "Yayında", SCHEDULED: "Zamanlandı", ARCHIVED: "Arşiv" } as const)[p.status]}</Pill>
        {p.isDemo ? <Pill>DEMO</Pill> : null}
        <a className="mini" href={`/urun/${p.slug}`} target="_blank" rel="noreferrer">Mağazada gör ↗</a>
        <form action={duplicateProduct}><Back to={back} /><input type="hidden" name="id" value={p.id} /><button className="mini">Kopyala</button></form>
      </div>
      <div className="lv-ordgrid" style={{ marginTop: 18 }}>
      <div>
      <Panel title="Ürün bilgileri">
        <form className="vform" action={saveProduct} id="urun-form">
          <Back to={back} /><input type="hidden" name="id" value={p.id} />
          <label>Ürün adı (H1)<input name="name" defaultValue={p.name} required /></label>
          <div className="row2">
            <label>Türkçe URL<input name="slug" defaultValue={p.slug} /><span className="hint">Değiştirirseniz eski adres otomatik 301 ile yönlenir.</span></label>
            <label>Kategori<select name="categoryId" defaultValue={p.categoryId ?? ""}><option value="">—</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          </div>
          <label>Kısa açıklama<textarea name="shortDesc" defaultValue={p.shortDesc ?? ""} maxLength={300} /></label>
          <label>Açıklama<textarea name="description" defaultValue={p.description ?? ""} style={{ minHeight: 160 }} /></label>
          <div className="row2">
            <label>Kullanım ve bakım<textarea name="careInfo" defaultValue={p.careInfo ?? ""} /></label>
            <label>Teslimat bilgisi<textarea name="deliveryInfo" defaultValue={p.deliveryInfo ?? ""} /></label>
          </div>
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
          <div className="row2"><ImageField label="Yeni görsel" name="file" accept="image/jpeg,image/png,image/webp,image/avif" hint="JPG, PNG, WebP · en fazla 8 MB" required /><label>Alt metin<input name="alt" required defaultValue={p.name} /></label></div>
          <button className="mini primary">Görsel yükle</button>
          <span className="hint">Görseller otomatik WebP&apos;ye dönüştürülür, EXIF verisi silinir.</span>
        </form>
      </Panel>
      <div id="varyantlar" />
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
            <p className="small">Stok: <strong>{v.stock}</strong> · Rezerve: {v.reserved} · Satılabilir: <strong className={v.stock - v.reserved <= v.lowStockAt ? "lv-late" : undefined}>{v.stock - v.reserved}</strong>{v.stock - v.reserved <= v.lowStockAt ? " (kritik)" : ""} · Kâr marjı: <strong>{(() => { const m = marginOf(v.salePriceKurus ?? v.priceKurus, v.costKurus, p.taxRateBps); return m == null ? "maliyet girilmemiş" : `%${Math.round(m * 100)} (${formatTRY(Math.round(((v.salePriceKurus ?? v.priceKurus) * 10000) / (10000 + p.taxRateBps)) - (v.costKurus ?? 0))} / adet, KDV hariç)`; })()}</strong></p>
            <form className="btnrow" action={adjustStock}>
              <Back to={back} /><input type="hidden" name="variantId" value={v.id} />
              <input name="delta" type="number" placeholder="+10 / -2" aria-label="Stok değişimi" style={{ width: 110, minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} />
              <input name="reason" placeholder="Açıklama (sayım, fire, tedarik…)" aria-label="Açıklama" style={{ flex: 1, minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} />
              <button className="mini">Stok hareketi ekle</button>
            </form>
            <details className="lv-adv"><summary>Son stok hareketleri ({v.movements.length})</summary>
              <Table head={["Tarih", "Tür", "Miktar", "Açıklama"]} rows={v.movements.map((m) => [m.createdAt.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" }), MOVEMENT_LABELS[m.type] ?? m.type, m.quantity > 0 ? `+${m.quantity}` : m.quantity, m.reason ?? ""])} empty="Hareket yok." />
              <Link className="small" href={`/admin/urunler/stok?q=${encodeURIComponent(v.sku)}`}>Tüm hareketler ↗</Link>
            </details>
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
      </div>
      <div>
        <Panel title="Yayın">
          <div className="vform">
            <label>Yayın durumu<select name="status" form="urun-form" defaultValue={p.status}><option value="DRAFT">Taslak</option><option value="PUBLISHED">Yayında</option><option value="SCHEDULED">Zamanlanmış</option><option value="ARCHIVED">Arşiv (satıştan kaldır)</option></select></label>
            <label>Yayın tarihi (zamanlanmış için)<input type="datetime-local" name="publishAt" form="urun-form" defaultValue={dt(p.publishAt)} /></label>
            <label className="check"><input type="checkbox" name="featured" form="urun-form" defaultChecked={p.featured} /> Ana sayfa “Öne çıkanlar”da göster</label>
            <label className="check"><input type="checkbox" name="personalized" form="urun-form" defaultChecked={!p.returnable} /> Kişiye özel üretim (kusurlu değilse iade edilemez)</label>
            <label>KDV (baz puan, 2000 = %20)<input type="number" name="taxRateBps" form="urun-form" defaultValue={p.taxRateBps} /></label>
            <button className="btn" form="urun-form">Kaydet</button>
          </div>
        </Panel>
        <Panel title="Yayın kontrol listesi">
          <ul className="lv-check">{checks.map(([ok, t]) => <li key={t} className={ok ? undefined : "no"}>{t}</li>)}</ul>
        </Panel>
        <Panel title="Satış">
          <div className="lv-sum" style={{ marginTop: 0 }}>
            <span className="muted">Son 30 gün</span><span>{sold30.get(p.id) ?? 0} adet</span>
            <span className="muted">Toplam</span><span>{soldAll.get(p.id) ?? 0} adet</span>
            <span className="muted">Satılabilir stok</span><span>{avail}</span>
            <span className="muted">Tahmini tükenme</span><span>{(() => { const r = (sold30.get(p.id) ?? 0) / 30; return r > 0 && avail > 0 ? `~${Math.max(1, Math.round(avail / r))} gün` : "—"; })()}</span>
          </div>
        </Panel>
        <Panel title="Arama motoru (SEO)">
          <div className="vform">
            <label>SEO başlığı<input name="seoTitle" form="urun-form" defaultValue={p.seoTitle ?? ""} maxLength={70} /><span className="hint">Boşsa ürün adı · önerilen ≤ 60 karakter</span></label>
            <label>Meta açıklama<textarea name="seoDesc" form="urun-form" defaultValue={p.seoDesc ?? ""} maxLength={170} /><span className="hint">Önerilen 120–160 karakter</span></label>
            <label className="check"><input type="checkbox" name="noindex" form="urun-form" defaultChecked={p.noindex} /> Arama motorlarında indeksleme (noindex)</label>
            <div className="review" style={{ margin: 0 }}><small className="muted">lavionne.com › urun › {p.slug}</small><br /><strong style={{ color: "#1a0dab" }}>{seoTitle.slice(0, 60)}{seoTitle.length > 60 ? "…" : ""} | LAVIONNE</strong><br /><small>{(p.seoDesc ?? p.shortDesc ?? "").slice(0, 160)}</small></div>
            <button className="mini" form="urun-form">Kaydet</button>
          </div>
        </Panel>
      </div>
      </div>
    </>
  );
}
