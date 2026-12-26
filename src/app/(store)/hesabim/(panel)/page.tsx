import Link from "next/link";
import { db } from "@/lib/db";
import { requireCustomer } from "@/lib/session";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS } from "@/lib/commerce/state";
import { ApiButton } from "@/components/store/ApiForm";

export const metadata = { title: "Hesabım" };

export default async function AccountHome() {
  const c = await requireCustomer();
  const [orders, loyalty] = await Promise.all([
    db.order.findMany({ where: { customerId: c.id }, orderBy: { placedAt: "desc" }, take: 3 }),
    db.loyaltyAccount.findUnique({ where: { customerId: c.id }, include: { transactions: { orderBy: { createdAt: "desc" }, take: 5 } } }),
  ]);
  const tier = loyalty?.tierId ? await db.loyaltyTier.findUnique({ where: { id: loyalty.tierId } }) : null;
  return (
    <>
      <h1 style={{ marginTop: 0 }}>Merhaba, {c.name.split(" ")[0]}.</h1>
      {!c.emailVerifiedAt ? <p className="demoNote">E-posta adresiniz doğrulanmadı. Sipariş verebilmek için <Link href="/hesabim/dogrulama">doğrulayın ↗︎</Link></p> : null}
      {c.status === "PAUSED" ? <p className="demoNote">Hesabınız geçici olarak duraklatılmıştır; yeni sipariş verilemez. Geçmiş siparişleriniz ve faturalarınız erişilebilir.</p> : null}
      <div className="stats" style={{ marginTop: 18 }}>
        <div className="stat"><span>Dünya puanı</span><strong>{loyalty?.balance ?? 0}</strong></div>
        <div className="stat"><span>Seviye</span><strong>{tier?.name ?? "—"}</strong></div>
        <div className="stat"><span>Sipariş</span><strong>{orders.length}</strong></div>
      </div>
      <section className="lv-card" style={{ marginTop: 20 }}>
        <h2>Son siparişler</h2>
        {orders.length ? (
          <table className="lv-table">
            <thead><tr><th>Sipariş</th><th>Tarih</th><th>Tutar</th><th>Durum</th></tr></thead>
            <tbody>{orders.map((o) => (
              <tr key={o.id}><td><Link href={`/hesabim/siparisler/${o.number}`}>{o.number}</Link></td><td>{o.placedAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}</td><td>{formatTRY(o.totalKurus)}</td><td><span className="pill">{ORDER_LABELS[o.status]}</span></td></tr>
            ))}</tbody>
          </table>
        ) : <p className="muted">Henüz siparişiniz yok. <Link href="/urunler">Koleksiyonu keşfedin ↗︎</Link></p>}
      </section>
      <section className="lv-card">
        <h2>Hesap bilgileri</h2>
        <div className="kv"><span className="muted">Ad soyad</span><span>{c.name}</span><span className="muted">E-posta</span><span>{c.email}</span><span className="muted">Telefon</span><span>{c.phone ?? "—"}</span></div>
        <div style={{ marginTop: 16, display: "flex", gap: 8, flexWrap: "wrap" }}>
          <ApiButton action="/api/account/logout" label="Çıkış yap" />
          <ApiButton action="/api/account/logout-all" label="Tüm cihazlardan çıkış" confirm="Tüm oturumlar kapatılsın mı?" />
        </div>
      </section>
    </>
  );
}
