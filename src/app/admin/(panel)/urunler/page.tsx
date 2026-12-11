import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { formatTRY } from "@/lib/money";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, Table, type SP } from "@/components/admin/ui";

const PER = 25;
const STATUS_LABEL = { DRAFT: "Taslak", PUBLISHED: "Yayında", SCHEDULED: "Zamanlandı", ARCHIVED: "Arşiv" } as const;

export default async function Products({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("catalog");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const q = sp.q?.trim();
  const where: Prisma.ProductWhereInput = {
    ...(sp.durum && sp.durum in STATUS_LABEL ? { status: sp.durum as keyof typeof STATUS_LABEL } : { status: { not: "ARCHIVED" } }),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { variants: { some: { sku: { contains: q, mode: "insensitive" } } } }, { variants: { some: { barcode: { contains: q } } } }, { category: { name: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const [total, list] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({ where, orderBy: { updatedAt: "desc" }, skip: (page - 1) * PER, take: PER, include: { category: true, images: { take: 1, orderBy: { sortOrder: "asc" }, include: { media: true } }, variants: { orderBy: { sortOrder: "asc" } } } }),
  ]);
  return (
    <>
      <AdminHeader title="Ürünler ve stok" sp={sp} />
      <Panel title="Ürün kataloğu" actions={<><a className="mini" href="/admin/export/urunler">CSV dışa aktar</a><Link className="mini primary" href="/admin/urunler/yeni">+ Ürün oluştur</Link></>}>
        <form className="toolsrow" method="get">
          <input name="q" defaultValue={q} placeholder="Ürün, SKU, barkod veya kategori ara" />
          <div className="btnrow"><select name="durum" defaultValue={sp.durum ?? ""}><option value="">Arşiv hariç tümü</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><button className="mini primary">Filtrele</button></div>
        </form>
        <Table head={["Ürün", "Kategori", "Satış fiyatı", "Stok (satılabilir)", "Yayın", "İşlem"]} rows={list.map((p) => {
          const v = p.variants[0];
          const stock = p.variants.reduce((a, x) => a + x.stock, 0);
          const avail = p.variants.reduce((a, x) => a + x.stock - x.reserved, 0);
          return [
            <div className="tableproduct" key="p">{p.images[0] ? <img src={p.images[0].media.url} alt="" /> : null}<div><strong>{p.name}</strong>{p.isDemo ? <> <Pill>DEMO</Pill></> : null}<br /><small>{p.variants.map((x) => x.sku).join(", ")}</small></div></div>,
            p.category?.name ?? "—",
            v ? <>{v.salePriceKurus ? <><s>{formatTRY(v.priceKurus)}</s> </> : null}{formatTRY(v.salePriceKurus ?? v.priceKurus)}</> : "—",
            <Pill key="s" tone={avail <= 0 ? "bad" : undefined}>{stock} ({avail})</Pill>,
            <Pill key="y" tone={p.status === "PUBLISHED" ? "ok" : undefined}>{STATUS_LABEL[p.status]}</Pill>,
            <Link key="e" className="mini" href={`/admin/urunler/${p.id}`}>Düzenle</Link>,
          ];
        })} />
        <Pager base="/admin/urunler" page={page} pages={Math.ceil(total / PER)} params={{ q, durum: sp.durum }} />
      </Panel>
    </>
  );
}
