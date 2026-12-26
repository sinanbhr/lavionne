import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { formatTRY } from "@/lib/money";
import { EXTRA_SORTS, PRODUCT_TABS, SORTS, marginOf, productCounts, productTabOf, productWhere, soldByProduct } from "@/lib/services/product-admin";
import { StockStep } from "@/components/admin/StockStep";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, Stat, type SP } from "@/components/admin/ui";
import { SelectAll } from "@/components/admin/OrderBulk";
import { bulkProducts, quickStock } from "./actions";

const PER = 30;
const STATUS_LABEL = { DRAFT: "Taslak", PUBLISHED: "Yayında", SCHEDULED: "Zamanlandı", ARCHIVED: "Arşiv" } as const;
const pct = (m: number | null) => (m == null ? "—" : `%${Math.round(m * 100)}`);

export default async function Products({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("catalog");
  const sp = await searchParams;
  const tab = productTabOf(sp.sekme);
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const sort = sp.sirala && (sp.sirala in SORTS || sp.sirala in EXTRA_SORTS) ? sp.sirala : "guncel";
  const where = await productWhere(sp);
  const include = { category: true, images: { take: 1, orderBy: { sortOrder: "asc" as const }, include: { media: true } }, variants: { orderBy: { sortOrder: "asc" as const } } };
  const [total, counts, cats] = await Promise.all([db.product.count({ where }), productCounts(), db.category.findMany({ where: { archivedAt: null }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } })]);

  // Stok ve satış sıralaması hesaplanan alanlara göre yapılır (sayfalama sonrası değil, tüm sonuç üzerinde)
  let list;
  let sold: Map<string, number>;
  if (sort === "stok" || sort === "satis") {
    const all = await db.product.findMany({ where, include });
    sold = await soldByProduct(all.map((p) => p.id));
    const avail = (p: (typeof all)[number]) => p.variants.filter((v) => v.active).reduce((a, v) => a + v.stock - v.reserved, 0);
    all.sort((a, b) => (sort === "stok" ? avail(a) - avail(b) : (sold.get(b.id) ?? 0) - (sold.get(a.id) ?? 0)));
    list = all.slice((page - 1) * PER, page * PER);
  } else {
    list = await db.product.findMany({ where, include, orderBy: SORTS[sort as keyof typeof SORTS].orderBy, skip: (page - 1) * PER, take: PER });
    sold = await soldByProduct(list.map((p) => p.id));
  }
  const keep = (extra: Record<string, string | undefined>) => `/admin/urunler?${new URLSearchParams(Object.entries({ sekme: tab.key, q: sp.q, kategori: sp.kategori, sirala: sp.sirala, ...extra }).filter(([, v]) => v) as [string, string][])}`;
  const back = keep({ sayfa: page > 1 ? String(page) : undefined });

  return (
    <>
      <AdminHeader title="Ürünler ve stok" sp={sp} />
      <div className="stats lv-tabbed">
        <Link className="stat lv-statlink" href={keep({ sekme: "yayinda", sayfa: undefined })}><span>Yayında</span><strong>{counts.yayinda}</strong></Link>
        <Link className="stat lv-statlink" href={keep({ sekme: "kritik", sayfa: undefined })}><span>Kritik stok</span><strong className={counts.kritik ? "lv-late" : undefined}>{counts.kritik}</strong></Link>
        <Link className="stat lv-statlink" href={keep({ sekme: "tukendi", sayfa: undefined })}><span>Tükendi</span><strong className={counts.tukendi ? "lv-late" : undefined}>{counts.tukendi}</strong></Link>
        <Stat label={`Stok değeri (maliyet, demo hariç${counts.missingCost ? ` · ${counts.missingCost} varyantta maliyet eksik` : ""})`} value={formatTRY(counts.stockCost)} />
      </div>

      <nav className="lv-tabs" aria-label="Ürün durumları">
        {PRODUCT_TABS.map((t) => (
          <Link key={t.key} href={keep({ sekme: t.key, sayfa: undefined })} className={t.key === tab.key ? "active" : ""} aria-current={t.key === tab.key ? "page" : undefined}>{t.label} <span>{counts[t.key]}</span></Link>
        ))}
      </nav>

      <Panel title={tab.label} actions={<><Link className="mini" href="/admin/urunler/stok">Stok hareketleri ve toplu giriş</Link><a className="mini" href="/admin/export/urunler">CSV dışa aktar</a><Link className="mini primary" href="/admin/urunler/yeni">+ Ürün oluştur</Link></>}>
        <form className="lv-ordtools lv-prodtools" method="get">
          <input type="hidden" name="sekme" value={tab.key} />
          <input name="q" defaultValue={sp.q} placeholder="Ürün adı, SKU, barkod veya kategori" aria-label="Ürün ara" />
          <select name="kategori" defaultValue={sp.kategori ?? ""} aria-label="Kategori"><option value="">Tüm kategoriler</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}<option value="yok">Kategorisiz</option></select>
          <select name="sirala" defaultValue={sort} aria-label="Sıralama">{Object.entries(SORTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}{Object.entries(EXTRA_SORTS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <button className="mini primary">Uygula</button>
        </form>

        <form id="toplu-urun" action={bulkProducts}><input type="hidden" name="_back" value={back} /></form>
        {list.length ? (
          <div className="tablewrap">
            <table className="vtable lv-ordtable lv-prodcards">
              <thead><tr><th><SelectAll form="toplu-urun" /></th><th>Ürün</th><th>Fiyat</th><th>Marj</th><th>Stok (satılabilir)</th><th>30 gün satış</th><th>Durum</th><th>Hızlı stok</th></tr></thead>
              <tbody>
                {list.map((p) => {
                  const act = p.variants.filter((v) => v.active);
                  const avail = act.reduce((a, v) => a + v.stock - v.reserved, 0);
                  const low = act.some((v) => v.stock - v.reserved <= v.lowStockAt);
                  const prices = act.map((v) => v.salePriceKurus ?? v.priceKurus);
                  const min = Math.min(...prices), max = Math.max(...prices);
                  const v0 = act[0] ?? p.variants[0];
                  const m = v0 ? marginOf(v0.salePriceKurus ?? v0.priceKurus, v0.costKurus, p.taxRateBps) : null;
                  return (
                    <tr key={p.id}>
                      <td className="c-sel"><input type="checkbox" name="ids" value={p.id} form="toplu-urun" aria-label={`${p.name} seç`} /></td>
                      <td className="c-prod">
                        <div className="tableproduct">{p.images[0] ? <img src={p.images[0].media.url} alt="" /> : <span className="lv-noimg" aria-hidden>—</span>}
                          <div><Link className="lv-cardlink" href={`/admin/urunler/${p.id}`}><strong>{p.name}</strong></Link>{p.featured ? <> <Pill>Öne çıkan</Pill></> : null}{p.isDemo ? <> <Pill>DEMO</Pill></> : null}<br /><small>{p.category?.name ?? "Kategorisiz"} · {p.variants.length > 1 ? `${p.variants.length} varyant` : v0?.sku}</small></div>
                        </div>
                      </td>
                      <td className="c-price">{prices.length ? (min === max ? formatTRY(min) : `${formatTRY(min)} – ${formatTRY(max)}`) : "—"}{v0?.salePriceKurus ? <><br /><small><s>{formatTRY(v0.priceKurus)}</s></small></> : null}</td>
                      <td className="c-margin" data-label="Marj">{p.variants.length > 1 && m != null ? <small>{pct(m)}*</small> : pct(m)}</td>
                      <td className="c-stock" data-label="Stok">
                        <Pill tone={avail <= 0 ? "bad" : low ? "bad" : "ok"}>{avail <= 0 ? "Tükendi" : avail}</Pill>
                        {low && avail > 0 ? <><br /><small className="lv-late">Kritik</small></> : null}
                        {p.variants.length > 1 ? <><br /><small className="muted">{act.map((v) => `${v.name}: ${v.stock - v.reserved}`).join(" · ")}</small></> : null}
                      </td>
                      <td className="c-sold" data-label="30 gün satış">{sold.get(p.id) ?? 0}</td>
                      <td className="c-state"><Pill tone={p.status === "PUBLISHED" ? "ok" : undefined}>{STATUS_LABEL[p.status]}</Pill></td>
                      <td className="c-act">
                        {p.variants.length === 1 && v0 ? (
                          <form action={quickStock} className="lv-qstock">
                            <input type="hidden" name="_back" value={back} /><input type="hidden" name="variantId" value={v0.id} />
                            <StockStep by={-1} /><input name="delta" type="number" placeholder="+/−" aria-label={`${p.name} stok değişimi`} required /><StockStep by={1} />
                            <button className="mini">Ekle</button>
                          </form>
                        ) : <Link className="mini" href={`/admin/urunler/${p.id}#varyantlar`}>Varyantlar</Link>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div className="empty">{sp.q ? "Aramanızla eşleşen ürün yok." : `"${tab.label}" görünümünde ürün yok.`}</div>}

        {list.length ? (
          <div className="lv-bulk">
            <span className="small muted">Seçilenler:</span>
            <button className="mini" form="toplu-urun" name="op" value="publish">Yayınla</button>
            <button className="mini" form="toplu-urun" name="op" value="draft">Taslağa al</button>
            <button className="mini" form="toplu-urun" name="op" value="feature">Öne çıkar</button>
            <button className="mini" form="toplu-urun" name="op" value="unfeature">Öne çıkandan kaldır</button>
            <button className="mini" form="toplu-urun" name="op" value="archive">Arşivle</button>
            <select name="categoryId" form="toplu-urun" aria-label="Atanacak kategori" defaultValue=""><option value="">Kategori seç…</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <button className="mini" form="toplu-urun" name="op" value="category">Kategoriye taşı</button>
            {tab.key === "arsiv" ? (
              <span className="lv-bulk-del">
                <label className="small"><input type="checkbox" name="silOnay" form="toplu-urun" /> Kalıcı silmeyi onaylıyorum</label>
                <button className="mini" form="toplu-urun" name="op" value="delete">Kalıcı sil</button>
              </span>
            ) : null}
          </div>
        ) : null}
        {tab.key === "arsiv" && list.length ? <p className="small muted">Kalıcı sil yalnızca arşivdeki ve hiç siparişte geçmemiş ürünleri siler; görselleri, varyantları ve stok hareketleri de silinir, geri alınamaz. Siparişte geçen ürünler kayıtlar için arşivde kalır.</p> : null}
        <Pager base="/admin/urunler" page={page} pages={Math.ceil(total / PER)} params={{ sekme: tab.key, q: sp.q, kategori: sp.kategori, sirala: sp.sirala }} />
        <p className="small muted">Satılabilir = stok − ödeme bekleyen siparişlerin rezervasyonu. Marj, KDV hariç satış fiyatı ile maliyet arasındaki farktır (* çok varyantlı üründe ilk varyant). Hızlı stok alanına +10 (giriş) veya −2 (çıkış) yazın; her değişiklik stok hareketlerine kaydedilir.</p>
      </Panel>
    </>
  );
}
