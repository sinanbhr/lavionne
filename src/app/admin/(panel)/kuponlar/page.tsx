import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { kurusToInput } from "@/lib/admin-action";
import { formatTRY } from "@/lib/money";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { saveCoupon } from "./actions";

const KIND = { PERCENT: "Yüzde", AMOUNT: "Tutar", FREE_SHIPPING: "Ücretsiz kargo" } as Record<string, string>;
const dt = (d: Date | null) => (d ? new Date(d.getTime() + 3 * 3600e3).toISOString().slice(0, 16) : "");

export default async function Coupons({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("marketing");
  const sp = await searchParams;
  const [list, cats] = await Promise.all([
    db.coupon.findMany({ orderBy: { createdAt: "desc" }, include: { _count: { select: { usages: { where: { reversed: false } } } } } }),
    db.category.findMany({ where: { archivedAt: null } }),
  ]);
  const e = sp.duzenle ? list.find((c) => c.id === sp.duzenle) : undefined;
  const now = new Date();
  return (
    <>
      <AdminHeader title="Kuponlar" sp={sp} desc="Kupon kullanımı yalnızca ödeme onaylandığında sayılır; iptal ve tam iadede geri alınır. Personel indirimiyle birleşmez (birleşebilir işaretli değilse)." />
      <Panel title="Kuponlar" actions={<a className="mini primary" href="/admin/kuponlar?yeni=1#form">+ Kupon oluştur</a>}>
        <Table head={["Kod", "Tür", "Değer", "Min. sepet", "Kullanım", "Geçerlilik", "Durum", ""]} rows={list.map((c) => {
          const live = c.active && (!c.startsAt || c.startsAt <= now) && (!c.endsAt || c.endsAt > now) && (c.usageLimit == null || c.usedCount < c.usageLimit);
          return [<strong key="c">{c.code}</strong>, KIND[c.kind], c.kind === "PERCENT" ? `%${c.value / 100}` : c.kind === "AMOUNT" ? formatTRY(c.value) : "—", formatTRY(c.minCartKurus), `${c._count.usages}${c.usageLimit ? ` / ${c.usageLimit}` : ""}`,
            `${c.startsAt?.toLocaleDateString("tr-TR") ?? "—"} – ${c.endsAt?.toLocaleDateString("tr-TR") ?? "süresiz"}`, <Pill key="s" tone={live ? "ok" : "bad"}>{live ? "Geçerli" : c.active ? "Süre/limit dışı" : "Pasif"}</Pill>,
            <a key="e" className="mini" href={`/admin/kuponlar?duzenle=${c.id}#form`}>Düzenle</a>];
        })} />
      </Panel>
      {e || sp.yeni ? (
        <div id="form"><Panel title={e ? `Düzenle: ${e.code}` : "Yeni kupon"}>
          <form className="vform" action={saveCoupon}>
            <input type="hidden" name="_back" value="/admin/kuponlar" />{e ? <input type="hidden" name="id" value={e.id} /> : null}
            <div className="row3">
              <label>Kod<input name="code" defaultValue={e?.code} required style={{ textTransform: "uppercase" }} /></label>
              <label>Tür<select name="kind" defaultValue={e?.kind ?? "PERCENT"}><option value="PERCENT">Yüzde indirim</option><option value="AMOUNT">Sabit tutar (₺)</option><option value="FREE_SHIPPING">Ücretsiz kargo</option></select></label>
              <label>Değer (% veya ₺)<input name="value" defaultValue={e ? (e.kind === "PERCENT" ? String(e.value / 100) : kurusToInput(e.value)) : ""} /></label>
            </div>
            <div className="row3">
              <label>Minimum sepet (₺)<input name="minCart" defaultValue={kurusToInput(e?.minCartKurus ?? 0)} /></label>
              <label>Maksimum indirim (₺)<input name="maxDiscount" defaultValue={kurusToInput(e?.maxDiscountKurus)} /></label>
              <label>Segmentler (virgülle)<input name="segments" defaultValue={e?.segments.join(", ")} placeholder="VIP" /></label>
            </div>
            <div className="row3">
              <label>Başlangıç<input type="datetime-local" name="startsAt" defaultValue={dt(e?.startsAt ?? null)} /></label>
              <label>Bitiş<input type="datetime-local" name="endsAt" defaultValue={dt(e?.endsAt ?? null)} /></label>
              <label>Toplam kullanım limiti<input type="number" name="usageLimit" defaultValue={e?.usageLimit ?? ""} /></label>
            </div>
            <div className="row3">
              <label>Müşteri başına limit<input type="number" name="perCustomer" defaultValue={e ? (e.perCustomer ?? "") : 1} /></label>
              <label>Kategori kısıtı<select name="categoryIds" defaultValue={e?.categoryIds[0] ?? ""}><option value="">Tüm ürünler</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
              <label>Ürün ID kısıtı (virgülle)<input name="productIds" defaultValue={e?.productIds.join(", ")} /></label>
            </div>
            <label className="check"><input type="checkbox" name="stackable" defaultChecked={e?.stackable} /> Personel indirimiyle birleşebilir</label>
            <label className="check"><input type="checkbox" name="active" defaultChecked={e?.active ?? true} /> Aktif</label>
            <button className="mini primary">Kaydet</button>
          </form>
        </Panel></div>
      ) : null}
    </>
  );
}
