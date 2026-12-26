import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { formatTRY } from "@/lib/money";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, Table, type SP } from "@/components/admin/ui";

const PER = 25;
const STATUS_LABEL = { ACTIVE: "Aktif", PAUSED: "Duraklatıldı", SUSPENDED: "Askıya alındı" } as const;

export default async function Customers({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("customers");
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const q = sp.q?.trim();
  const where: Prisma.CustomerWhereInput = {
    ...(sp.durum && sp.durum in STATUS_LABEL ? { status: sp.durum as keyof typeof STATUS_LABEL } : {}),
    ...(sp.segment ? { segment: sp.segment } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] } : {}),
  };
  const [total, list] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER, take: PER, include: { loyaltyAccount: true, _count: { select: { orders: true } } } }),
  ]);
  const spend = list.length ? await db.order.groupBy({ by: ["customerId"], where: { customerId: { in: list.map((c) => c.id) }, status: { in: ["PAID", "PREPARING", "SHIPPED", "DELIVERED", "PARTIALLY_REFUNDED"] } }, _sum: { totalKurus: true } }) : [];
  return (
    <>
      <AdminHeader title="Müşteriler" sp={sp} />
      <Panel title="Müşteri listesi" actions={<a className="mini" href={`/admin/export/musteriler`}>CSV dışa aktar</a>}>
        <form className="toolsrow" method="get">
          <input name="q" defaultValue={q} placeholder="Ad, e-posta veya telefon ara" />
          <div className="btnrow"><select name="durum" defaultValue={sp.durum ?? ""}><option value="">Tüm durumlar</option>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select><button className="mini primary">Filtrele</button></div>
        </form>
        <Table head={["Müşteri", "Kayıt", "Sipariş", "Toplam harcama", "Puan", "Durum", ""]} rows={list.map((c) => [
          <div key="n"><strong>{c.name}</strong>{c.isDemo ? <> <Pill>DEMO</Pill></> : null}<br /><small>{c.email}{c.emailVerifiedAt ? "" : " · doğrulanmadı"}</small></div>,
          c.createdAt.toLocaleDateString("tr-TR"), c._count.orders,
          formatTRY(spend.find((s) => s.customerId === c.id)?._sum.totalKurus ?? 0),
          c.loyaltyAccount?.balance ?? 0,
          <Pill key="s" tone={c.status === "ACTIVE" ? "ok" : "bad"}>{STATUS_LABEL[c.status]}</Pill>,
          <Link key="l" className="mini" href={`/admin/musteriler/${c.id}`}>Kart</Link>,
        ])} />
        <Pager base="/admin/musteriler" page={page} pages={Math.ceil(total / PER)} params={{ q, durum: sp.durum }} />
      </Panel>
    </>
  );
}
