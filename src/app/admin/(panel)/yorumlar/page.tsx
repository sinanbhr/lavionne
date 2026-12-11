import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, Stat, type SP } from "@/components/admin/ui";
import { moderateReview } from "./actions";

const PER = 20;
const LABEL: Record<string, string> = { PENDING: "Onay bekliyor", PUBLISHED: "Yayında", REJECTED: "Reddedildi" };

export default async function Reviews({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("reviews");
  const sp = await searchParams;
  const status = sp.durum && LABEL[sp.durum] ? sp.durum : "PENDING";
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const where: Prisma.ReviewWhereInput = { status, ...(sp.puan ? { rating: Number(sp.puan) } : {}) };
  const [counts, avg, total, list] = await Promise.all([
    db.review.groupBy({ by: ["status"], _count: true }),
    db.review.aggregate({ where: { status: "PUBLISHED" }, _avg: { rating: true } }),
    db.review.count({ where }),
    db.review.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER, take: PER, include: { product: true, customer: true, orderItem: { include: { order: true } } } }),
  ]);
  const c = (s: string) => counts.find((x) => x.status === s)?._count ?? 0;
  const back = `/admin/yorumlar`;
  return (
    <>
      <AdminHeader title="Yorumlar ve puanlar" sp={sp} desc="Yalnızca teslim edilmiş siparişteki ürün için, sipariş kalemi başına bir doğrulanmış yorum yazılabilir. Yalnızca yayındaki yorumlar puan ortalamasına ve yapılandırılmış veriye girer." />
      <div className="stats"><Stat label="Onay bekleyen" value={c("PENDING")} /><Stat label="Yayında" value={c("PUBLISHED")} /><Stat label="Reddedilen" value={c("REJECTED")} /><Stat label="Ortalama puan" value={avg._avg.rating ? avg._avg.rating.toFixed(1) : "—"} /></div>
      <Panel title={LABEL[status]!} actions={<>{Object.entries(LABEL).map(([k, v]) => <a key={k} className={`mini${k === status ? " primary" : ""}`} href={`/admin/yorumlar?durum=${k}`}>{v}</a>)}</>}>
        {list.length ? list.map((r) => (
          <div className="review" key={r.id}>
            <div className="btnrow" style={{ justifyContent: "space-between" }}>
              <strong>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)} · {r.product.name}</strong>
              <span className="small muted">{r.customer.name} · {r.orderItem.order.number} · {r.createdAt.toLocaleDateString("tr-TR")} <Pill tone="ok">Doğrulanmış alıcı</Pill></span>
            </div>
            {r.title ? <p><strong>{r.title}</strong></p> : null}
            <p>{r.body}</p>
            {r.rejectReason ? <p className="small">Red gerekçesi: {r.rejectReason}</p> : null}
            <form action={moderateReview} className="btnrow">
              <input type="hidden" name="_back" value={back} /><input type="hidden" name="id" value={r.id} />
              {r.status !== "PUBLISHED" ? <button className="mini primary" name="op" value="PUBLISHED">Yayınla</button> : <button className="mini" name="op" value="PENDING">Yayından kaldır</button>}
              {r.status !== "REJECTED" ? <><input name="reason" placeholder="Red gerekçesi" aria-label="Red gerekçesi" style={{ minHeight: 38, border: "1px solid #ddd", borderRadius: 8, padding: "0 8px" }} /><button className="mini" name="op" value="REJECTED">Reddet</button></> : null}
            </form>
          </div>
        )) : <div className="empty">Bu durumda yorum yok.</div>}
        <Pager base="/admin/yorumlar" page={page} pages={Math.ceil(total / PER)} params={{ durum: status }} />
      </Panel>
    </>
  );
}
