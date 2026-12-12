import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS } from "@/lib/commerce/state";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Stat, Table, type SP } from "@/components/admin/ui";
import { revokeSessions, saveCustomerNotes, setCustomerStatus } from "../actions";

const STATUS_LABEL = { ACTIVE: "Aktif", PAUSED: "Duraklatıldı", SUSPENDED: "Askıya alındı" } as const;
function Hidden({ back, id }: { back: string; id: string }) { return <><input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={id} /></>; }
const d = (x: Date) => x.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" });

export default async function CustomerCard({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: SP }) {
  await requireStaffPage("customers");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const c = await db.customer.findUnique({ where: { id }, include: {
    addresses: true, orders: { orderBy: { placedAt: "desc" }, take: 20 }, statusHistory: { orderBy: { createdAt: "desc" } },
    consents: { orderBy: { createdAt: "desc" }, take: 20 }, reviews: { include: { product: true } }, loyaltyAccount: { include: { transactions: { orderBy: { createdAt: "desc" }, take: 10 } } },
    sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } }, staffBenefit: true,
  } });
  if (!c) notFound();
  const paid = c.orders.filter((o) => ["PAID", "PREPARING", "SHIPPED", "DELIVERED", "PARTIALLY_REFUNDED"].includes(o.status));
  const spent = paid.reduce((a, o) => a + o.totalKurus, 0);
  const back = `/admin/musteriler/${c.id}`;
  return (
    <>
      <AdminHeader title={c.name} sp={sp} />
      <p className="small" style={{ marginTop: 8 }}><Link href="/admin/musteriler">← Müşteriler</Link> · {c.email} · {c.phone ?? "telefon yok"} {c.isDemo ? <Pill>DEMO</Pill> : null}</p>
      <div className="stats">
        <Stat label="Durum" value={STATUS_LABEL[c.status]} />
        <Stat label="Sipariş / harcama" value={`${paid.length} · ${formatTRY(spent)}`} />
        <Stat label="Ortalama sepet" value={paid.length ? formatTRY(Math.round(spent / paid.length)) : "—"} />
        <Stat label="Circle puanı" value={c.loyaltyAccount?.balance ?? 0} />
      </div>
      <div className="grid2">
        <Panel title="Hesap durumu">
          <p className="small">E-posta {c.emailVerifiedAt ? `doğrulandı (${d(c.emailVerifiedAt)})` : "doğrulanmadı"} · Açık oturum: {c.sessions.length}</p>
          <form className="vform" action={setCustomerStatus}>
            <Hidden back={back} id={c.id} />
            <label>Yeni durum<select name="status" defaultValue={c.status}><option value="ACTIVE">Aktif</option><option value="PAUSED">Duraklat (yeni alışverişi engelle)</option><option value="SUSPENDED">Askıya al (oturumları kapat)</option></select></label>
            <label>Gerekçe (zorunlu, denetim kaydına yazılır)<input name="reason" required /></label>
            <button className="mini primary">Durumu değiştir</button>
          </form>
          <form action={revokeSessions} style={{ marginTop: 10 }}><Hidden back={back} id={c.id} /><button className="mini">Tüm oturumları kapat</button></form>
          <Table head={["Tarih", "Değişim", "Gerekçe"]} rows={c.statusHistory.map((h) => [d(h.createdAt), `${STATUS_LABEL[h.from]} → ${STATUS_LABEL[h.to]}`, h.reason])} empty="Durum geçmişi yok." />
        </Panel>
        <Panel title="İç notlar ve segment">
          <form className="vform" action={saveCustomerNotes}>
            <Hidden back={back} id={c.id} />
            <label>Segment<input name="segment" defaultValue={c.segment ?? ""} placeholder="ör. VIP, kurumsal" /></label>
            <label>Notlar (yalnızca ekip görür)<textarea name="notes" defaultValue={c.notes ?? ""} /></label>
            <button className="mini primary">Kaydet</button>
          </form>
          {c.staffBenefit ? <p className="small">Personel avantajı: %{c.staffBenefit.discountBps / 100} · aylık limit {formatTRY(c.staffBenefit.monthlyLimitKurus)}</p> : null}
        </Panel>
      </div>
      <Panel title="Siparişler">
        <Table head={["No", "Tarih", "Tutar", "Durum"]} rows={c.orders.map((o) => [<Link key="n" href={`/admin/siparisler/${o.id}`}>{o.number}</Link>, d(o.placedAt), formatTRY(o.totalKurus), <Pill key="s">{ORDER_LABELS[o.status]}</Pill>])} empty="Sipariş yok." />
      </Panel>
      <div className="grid2">
        <Panel title="Adresler"><Table head={["Başlık", "Adres"]} rows={c.addresses.map((a) => [a.title, `${a.line}, ${a.district}/${a.city}`])} empty="Adres yok." /></Panel>
        <Panel title="İzin kayıtları (KVKK / ticari ileti)"><Table head={["Tarih", "Tür", "Durum", "Sürüm"]} rows={c.consents.map((x) => [d(x.createdAt), x.kind, x.granted ? "Verildi" : "Geri alındı", x.docVersion ?? "—"])} empty="Kayıt yok." /></Panel>
      </div>
      <Panel title="Yorumlar"><Table head={["Ürün", "Puan", "Durum"]} rows={c.reviews.map((r) => [r.product.name, r.rating, r.status])} empty="Yorum yok." /></Panel>
    </>
  );
}
