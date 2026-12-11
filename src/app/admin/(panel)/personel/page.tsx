import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { kurusToInput } from "@/lib/admin-action";
import { formatTRY } from "@/lib/money";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { saveBenefit } from "./actions";

export default async function StaffBenefits({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("staff-benefits");
  const sp = await searchParams;
  const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
  const [list, staffUsers] = await Promise.all([
    db.staffBenefit.findMany({ include: { customer: true, staff: true }, orderBy: { createdAt: "desc" } }),
    db.staffUser.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
  ]);
  const used = await Promise.all(list.map(async (b) => {
    const orders = await db.order.findMany({ where: { customerId: b.customerId, placedAt: { gte: monthStart }, status: { notIn: ["CANCELLED", "REFUNDED", "PENDING_PAYMENT", "PAYMENT_FAILED"] } }, select: { pricingSnapshot: true } });
    return orders.reduce((a, o) => a + Number((o.pricingSnapshot as { staffDiscountKurus?: number } | null)?.staffDiscountKurus ?? 0), 0);
  }));
  const e = sp.duzenle ? list.find((b) => b.id === sp.duzenle) : undefined;
  return (
    <>
      <AdminHeader title="Personel avantajları" sp={sp} desc="Personel indirimi müşteri hesabına tanımlanır, aylık limitle sınırlıdır ve kuponlarla (birleşebilir işaretli değilse) birleşmez." />
      <Panel title="Tanımlı avantajlar">
        <Table head={["Personel", "Hesap", "İndirim", "Aylık limit", "Bu ay kullanılan", "Geçerlilik", "Durum", ""]} rows={list.map((b, i) => [
          b.staff?.name ?? "—", b.customer.email, `%${b.discountBps / 100}`, formatTRY(b.monthlyLimitKurus), formatTRY(used[i] ?? 0),
          b.validUntil?.toLocaleDateString("tr-TR") ?? "süresiz", <Pill key="s" tone={b.active ? "ok" : "bad"}>{b.active ? "Aktif" : "Pasif"}</Pill>,
          <a key="e" className="mini" href={`/admin/personel?duzenle=${b.id}`}>Düzenle</a>,
        ])} />
      </Panel>
      <Panel title={e ? `Düzenle: ${e.customer.email}` : "Avantaj tanımla"}>
        <form className="vform" action={saveBenefit}>
          <input type="hidden" name="_back" value="/admin/personel" />
          <div className="row3">
            <label>Müşteri hesabı e-postası<input name="email" type="email" defaultValue={e?.customer.email} required readOnly={!!e} /></label>
            <label>Personel kaydı<select name="staffId" defaultValue={e?.staffId ?? ""}><option value="">—</option>{staffUsers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label>İndirim (%)<input name="discount" defaultValue={e ? e.discountBps / 100 : 20} /></label>
          </div>
          <div className="row3">
            <label>Aylık indirim limiti (₺)<input name="monthlyLimit" defaultValue={kurusToInput(e?.monthlyLimitKurus ?? 200000)} /></label>
            <label>Geçerlilik bitişi<input type="date" name="validUntil" defaultValue={e?.validUntil?.toISOString().slice(0, 10)} /></label>
            <label className="check" style={{ alignSelf: "end" }}><input type="checkbox" name="active" defaultChecked={e?.active ?? true} /> Aktif</label>
          </div>
          <button className="mini primary">Kaydet</button>
        </form>
      </Panel>
    </>
  );
}
