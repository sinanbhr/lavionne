import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { AdminHeader } from "@/components/admin/Header";
import { Pager, Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { AUDIENCES, CAMPAIGN_STATUS } from "@/lib/services/newsletter";
import { unsubscribe } from "./actions";

const PER = 30;
const L: Record<string, string> = { PENDING: "Onay bekliyor", SUBSCRIBED: "Abone", UNSUBSCRIBED: "Ayrıldı" };
const SRC: Record<string, string> = { footer: "Site altı formu", popup: "Açılır pencere", checkout: "Ödeme", account: "Hesap" };
const pct = (a: number, b: number) => (b ? `%${Math.round((a / b) * 100)}` : "—");
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5);
const tr = (d: Date) => d.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

export default async function Newsletter({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("marketing");
  const sp = await searchParams;
  const tab = sp.sekme === "aboneler" ? "aboneler" : "kampanyalar";
  const page = Math.max(1, Number(sp.sayfa ?? 1) || 1);
  const since30 = daysAgo(30);
  const where: Prisma.NewsletterSubscriberWhereInput = { ...(sp.durum && L[sp.durum] ? { status: sp.durum } : {}), ...(sp.q ? { email: { contains: sp.q, mode: "insensitive" } } : {}) };
  const [counts, new30, unsub30, total, list, campaigns, opensAll, sentAll] = await Promise.all([
    db.newsletterSubscriber.groupBy({ by: ["status"], _count: true }),
    db.newsletterSubscriber.count({ where: { status: "SUBSCRIBED", confirmedAt: { gte: since30 } } }),
    db.newsletterSubscriber.count({ where: { status: "UNSUBSCRIBED", unsubscribedAt: { gte: since30 } } }),
    tab === "aboneler" ? db.newsletterSubscriber.count({ where }) : 0,
    tab === "aboneler" ? db.newsletterSubscriber.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER, take: PER }) : [],
    db.newsletterCampaign.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { _count: { select: { deliveries: { where: { openedAt: { not: null } } } } } } }),
    db.newsletterDelivery.count({ where: { openedAt: { not: null } } }),
    db.newsletterDelivery.count({ where: { status: "SENT" } }),
  ]);
  const c = (s: string) => counts.find((x) => x.status === s)?._count ?? 0;
  const clicks = await db.newsletterDelivery.groupBy({ by: ["campaignId"], where: { clickedAt: { not: null } }, _count: true });
  const clickOf = (id: string) => clicks.find((x) => x.campaignId === id)?._count ?? 0;

  return (
    <>
      <AdminHeader title="Haber bülteni" sp={sp} desc="Kurumsal tasarımla kampanya hazırlayın, test edin, gönderin ya da zamanlayın. Yalnızca e-postasıyla aboneliğini onaylamış kişilere gider." />
      <div className="x-kpis" style={{ marginTop: 16 }}>
        <Link className="x-kpi" href="/admin/bulten?sekme=aboneler&durum=SUBSCRIBED"><span className="x-kpi-label">Onaylı abone</span><strong className="x-kpi-value">{c("SUBSCRIBED")}</strong><span className="x-kpi-hint">Son 30 günde +{new30} yeni · −{unsub30} ayrılan</span></Link>
        <Link className="x-kpi" href="/admin/bulten?sekme=aboneler&durum=PENDING"><span className="x-kpi-label">Onay bekleyen</span><strong className="x-kpi-value">{c("PENDING")}</strong><span className="x-kpi-hint">E-postadaki bağlantıya henüz tıklamadı</span></Link>
        <div className="x-kpi"><span className="x-kpi-label">Ortalama açılma</span><strong className="x-kpi-value">{pct(opensAll, sentAll)}</strong><span className="x-kpi-hint">{sentAll} gönderim üzerinden</span></div>
        <div className="x-kpi"><span className="x-kpi-label">İYS durumu</span><strong className="x-kpi-value" style={{ fontSize: 20 }}>Bağlı değil</strong><span className="x-kpi-hint">Aşağıdaki nota bakın</span></div>
      </div>

      <div className="lv-iys">
        <strong>Yasal not (İYS):</strong> Türkiye’de ticari elektronik ileti göndermeden önce alıcıların onayının İleti Yönetim Sistemi’ne (İYS) kayıtlı olması gerekir.
        Bu sistem yalnızca çift onaylı (e-postadaki bağlantıyla onaylanmış) abonelere gönderir, her e-postaya tek tıkla ayrılma bağlantısı ekler ve onay kayıtlarını saklar.
        İYS hesabınızın bilgileri girildiğinde onaylar otomatik aktarılacak; o zamana kadar gerçek (production) gönderimden önce onayları İYS’ye sizin aktarmanız gerekir.
      </div>

      <nav className="lv-tabs" aria-label="Bülten bölümleri" style={{ marginTop: 18 }}>
        <Link href="/admin/bulten" className={tab === "kampanyalar" ? "active" : ""}>Kampanyalar <span>{campaigns.length}</span></Link>
        <Link href="/admin/bulten?sekme=aboneler" className={tab === "aboneler" ? "active" : ""}>Aboneler <span>{c("SUBSCRIBED") + c("PENDING") + c("UNSUBSCRIBED")}</span></Link>
      </nav>

      {tab === "kampanyalar" ? (
        <Panel title="Kampanyalar" actions={<Link className="mini primary" href="/admin/bulten/kampanya/yeni">+ Yeni kampanya</Link>}>
          {campaigns.length ? (
            <ul className="lv-camps">
              {campaigns.map((k) => (
                <li key={k.id}>
                  <Link href={`/admin/bulten/kampanya/${k.id}`}>
                    <span className="main"><strong>{k.name}</strong><small className="muted">{k.subject}</small></span>
                    <span className="meta"><Pill tone={k.status === "SENT" ? "ok" : k.status === "CANCELLED" ? "bad" : undefined}>{CAMPAIGN_STATUS[k.status]}</Pill><small className="muted">{AUDIENCES[k.audience]?.label}</small></span>
                    <span className="nums">
                      {k.status === "SENT" || k.status === "SENDING" ? <>
                        <span><b>{k.sentCount}</b><small>gönderildi</small></span>
                        <span><b>{pct(k._count.deliveries, k.sentCount)}</b><small>açılma</small></span>
                        <span><b>{pct(clickOf(k.id), k.sentCount)}</b><small>tıklama</small></span>
                      </> : <span><small>{k.status === "SCHEDULED" && k.scheduledAt ? `Gönderim: ${tr(k.scheduledAt)}` : `Oluşturuldu: ${tr(k.createdAt)}`}</small></span>}
                    </span>
                    <span className="go">{k.status === "DRAFT" ? "Düzenle →" : "Aç →"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className="empty">
              Henüz kampanya yok. İlk bülteninizi hazırlayın: başlık, kısa bir metin ve vitrindeki ürünlerden seçki ekleyin; önizleyip kendinize test gönderin.
              <div style={{ marginTop: 12 }}><Link className="mini primary" href="/admin/bulten/kampanya/yeni">+ İlk kampanyayı oluştur</Link></div>
            </div>
          )}
        </Panel>
      ) : (
        <Panel title="Aboneler" actions={<a className="mini" href="/admin/export/bulten">CSV dışa aktar (yalnızca onaylı)</a>}>
          <form className="lv-subfilter" method="get">
            <input type="hidden" name="sekme" value="aboneler" />
            <input name="q" defaultValue={sp.q} placeholder="E-posta ara" aria-label="E-posta ara" />
            <select name="durum" defaultValue={sp.durum ?? ""} aria-label="Durum"><option value="">Tüm durumlar</option>{Object.entries(L).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <button className="mini primary">Filtrele</button>
          </form>
          {list.length ? (
            <Table head={["E-posta", "Kaynak", "Kayıt", "Onay", "Durum", ""]} rows={list.map((s) => [
              s.email, SRC[s.source] ?? s.source, s.createdAt.toLocaleDateString("tr-TR"), s.confirmedAt?.toLocaleDateString("tr-TR") ?? "—",
              <Pill key="s" tone={s.status === "SUBSCRIBED" ? "ok" : s.status === "UNSUBSCRIBED" ? "bad" : undefined}>{L[s.status]}</Pill>,
              s.status !== "UNSUBSCRIBED" ? <form key="u" action={unsubscribe}><input type="hidden" name="_back" value="/admin/bulten" /><input type="hidden" name="id" value={s.id} /><button className="mini">Aboneliği sonlandır</button></form> : null,
            ])} />
          ) : <div className="empty">{sp.q || sp.durum ? "Bu filtreye uyan abone yok." : "Henüz abone yok. Mağazanın alt kısmındaki bülten formundan kayıt olunca burada görünür."}</div>}
          <Pager base="/admin/bulten" page={page} pages={Math.ceil(total / PER)} params={{ sekme: "aboneler", q: sp.q, durum: sp.durum }} />
        </Panel>
      )}
    </>
  );
}
