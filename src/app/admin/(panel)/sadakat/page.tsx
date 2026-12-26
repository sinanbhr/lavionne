import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { kurusToInput } from "@/lib/admin-action";
import { formatTRY } from "@/lib/money";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Stat, Table, type SP } from "@/components/admin/ui";
import { adjustPoints, saveLoyaltySettings, saveTier } from "./actions";

const inp = { minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" } as const;

export default async function Loyalty({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("marketing");
  const sp = await searchParams;
  const [s, tiers, agg, tx] = await Promise.all([
    db.loyaltySettings.findUnique({ where: { id: 1 } }),
    db.loyaltyTier.findMany({ orderBy: { sortOrder: "asc" } }),
    db.loyaltyAccount.aggregate({ _sum: { balance: true }, _count: true }),
    db.loyaltyTransaction.findMany({ orderBy: { createdAt: "desc" }, take: 25, include: { account: { include: { customer: true } } } }),
  ]);
  const st = s ?? { enabled: true, pointValueKurus: 1, expiryDays: 365, maxRedeemBps: 2000 };
  return (
    <>
      <AdminHeader title="Müşteri sadakati (Lavionne Dünyası)" sp={sp} desc="Puanlar sipariş teslim edildiğinde kazanılır; iade ve iptalde geri alınır." />
      <div className="stats"><Stat label="Üye hesap" value={agg._count} /><Stat label="Dolaşımdaki puan" value={agg._sum.balance ?? 0} /><Stat label="Puan karşılığı" value={formatTRY((agg._sum.balance ?? 0) * st.pointValueKurus)} /><Stat label="Durum" value={st.enabled ? "Açık" : "Kapalı"} /></div>
      <Panel title="Program ayarları">
        <form className="vform" action={saveLoyaltySettings}>
          <input type="hidden" name="_back" value="/admin/sadakat" />
          <div className="row3">
            <label>1 puan = (kuruş)<input type="number" name="pointValueKurus" defaultValue={st.pointValueKurus} min={1} /></label>
            <label>Puan geçerlilik süresi (gün)<input type="number" name="expiryDays" defaultValue={st.expiryDays} /></label>
            <label>Sepetin en fazla yüzde kaçı puanla ödenir<input name="maxRedeem" defaultValue={st.maxRedeemBps / 100} /></label>
          </div>
          <label className="check"><input type="checkbox" name="enabled" defaultChecked={st.enabled} /> Program açık</label>
          <button className="mini primary">Kaydet</button>
        </form>
      </Panel>
      <Panel title="Seviyeler">
        {[...tiers, undefined].map((t, i) => (
          <form key={t?.id ?? "new"} className="btnrow" action={saveTier} style={{ marginBottom: 8 }}>
            <input type="hidden" name="_back" value="/admin/sadakat" />{t ? <input type="hidden" name="id" value={t.id} /> : null}
            <input name="name" defaultValue={t?.name} placeholder="Seviye adı" aria-label="Seviye adı" style={inp} required />
            <input name="minSpend" defaultValue={kurusToInput(t?.minSpendKurus ?? 0)} placeholder="Min. harcama ₺" aria-label="Min. harcama" style={{ ...inp, width: 130 }} />
            <input name="earnRate" defaultValue={t ? t.earnRateBps / 100 : ""} placeholder="Kazanım %" aria-label="Kazanım yüzdesi" style={{ ...inp, width: 100 }} />
            <input name="perks" defaultValue={t?.perks ?? ""} placeholder="Ayrıcalıklar" aria-label="Ayrıcalıklar" style={{ ...inp, flex: 1 }} />
            <input type="hidden" name="sortOrder" value={i} />
            <button className="mini">{t ? "Kaydet" : "+ Seviye ekle"}</button>
          </form>
        ))}
      </Panel>
      <Panel title="Manuel puan düzeltmesi">
        <form className="btnrow" action={adjustPoints}>
          <input type="hidden" name="_back" value="/admin/sadakat" />
          <input name="email" type="email" placeholder="Müşteri e-postası" aria-label="Müşteri e-postası" style={inp} required />
          <input name="points" type="number" placeholder="+500 / -200" aria-label="Puan" style={{ ...inp, width: 120 }} required />
          <input name="note" placeholder="Açıklama (zorunlu)" aria-label="Açıklama" style={{ ...inp, flex: 1 }} required />
          <button className="mini primary">Uygula</button>
        </form>
      </Panel>
      <Panel title="Son puan hareketleri">
        <Table head={["Tarih", "Müşteri", "Tür", "Puan", "Not"]} rows={tx.map((t) => [t.createdAt.toLocaleString("tr-TR"), t.account.customer.email, t.kind, t.points, t.note ?? ""])} />
      </Panel>
    </>
  );
}
