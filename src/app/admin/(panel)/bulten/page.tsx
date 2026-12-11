import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, Stat, Table, type SP } from "@/components/admin/ui";
import { unsubscribe } from "./actions";

const PER = 30;
const L: Record<string, string> = { PENDING: "Onay bekliyor", SUBSCRIBED: "Abone", UNSUBSCRIBED: "Ayrıldı" };

export default async function Newsletter({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("marketing");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const where: Prisma.NewsletterSubscriberWhereInput = { ...(sp.durum && L[sp.durum] ? { status: sp.durum } : {}), ...(sp.q ? { email: { contains: sp.q, mode: "insensitive" } } : {}) };
  const [counts, total, list] = await Promise.all([
    db.newsletterSubscriber.groupBy({ by: ["status"], _count: true }),
    db.newsletterSubscriber.count({ where }),
    db.newsletterSubscriber.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER, take: PER }),
  ]);
  const c = (s: string) => counts.find((x) => x.status === s)?._count ?? 0;
  return (
    <>
      <AdminHeader title="Haber bülteni" sp={sp} desc="Çift onaylı (double opt-in) abonelik. Ticari ileti göndermeden önce İYS kaydı zorunludur; İYS entegrasyonu için hesap bilgisi bekleniyor." />
      <div className="stats"><Stat label="Abone" value={c("SUBSCRIBED")} /><Stat label="Onay bekleyen" value={c("PENDING")} /><Stat label="Ayrılan" value={c("UNSUBSCRIBED")} /><Stat label="İYS senkronu" value="Bağlı değil" /></div>
      <Panel title="Aboneler" actions={<a className="mini" href="/admin/export/bulten">CSV dışa aktar (yalnızca onaylı)</a>}>
        <form className="toolsrow" method="get"><input name="q" defaultValue={sp.q} placeholder="E-posta ara" /><div className="btnrow"><select name="durum" defaultValue={sp.durum ?? ""}><option value="">Tümü</option>{Object.entries(L).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><button className="mini primary">Filtrele</button></div></form>
        <Table head={["E-posta", "Kaynak", "Kayıt", "Onay", "Durum", ""]} rows={list.map((s) => [
          s.email, s.source, s.createdAt.toLocaleDateString("tr-TR"), s.confirmedAt?.toLocaleDateString("tr-TR") ?? "—",
          <Pill key="s" tone={s.status === "SUBSCRIBED" ? "ok" : s.status === "UNSUBSCRIBED" ? "bad" : undefined}>{L[s.status]}</Pill>,
          s.status !== "UNSUBSCRIBED" ? <form key="u" action={unsubscribe}><input type="hidden" name="_back" value="/admin/bulten" /><input type="hidden" name="id" value={s.id} /><button className="mini">Aboneliği sonlandır</button></form> : null,
        ])} />
        <Pager base="/admin/bulten" page={page} pages={Math.ceil(total / PER)} params={{ q: sp.q, durum: sp.durum }} />
      </Panel>
    </>
  );
}
