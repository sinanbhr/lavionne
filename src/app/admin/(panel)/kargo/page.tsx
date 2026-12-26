import { carrierName, REFUND_STATUS } from "@/lib/labels-shared";
import Link from "next/link";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { formatTRY } from "@/lib/money";
import { ORDER_LABELS, SHIPMENT_LABELS } from "@/lib/commerce/state";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { getSetting } from "@/lib/settings";

export default async function Shipping({ searchParams }: { searchParams: SP }) {
  await requireStaffPage("orders");
  const sp = await searchParams;
  const [toShip, inTransit, refunds, shipping, openReturns] = await Promise.all([
    db.order.findMany({ where: { status: { in: ["PAID", "PREPARING"] }, isTest: false }, orderBy: { paidAt: "asc" }, include: { customer: true } }),
    db.shipment.findMany({ where: { status: { in: ["LABEL_CREATED", "IN_TRANSIT", "OUT_FOR_DELIVERY", "EXCEPTION"] }, order: { isTest: false } }, orderBy: { updatedAt: "desc" }, include: { order: true } }),
    db.refund.findMany({ where: { order: { isTest: false } }, orderBy: { createdAt: "desc" }, take: 30, include: { order: true } }),
    getSetting("shipping"),
    db.returnRequest.count({ where: { order: { isTest: false }, OR: [{ status: { in: ["REQUESTED", "APPROVED", "RECEIVED"] } }, { objection: { not: null }, objectionReply: null }] } }),
  ]);
  return (
    <>
      <AdminHeader title="Kargo ve iade" sp={sp} desc={`Kargo modu: ${shipping.carrier === "manual" ? "manuel takip (kargo API bilgisi bekleniyor)" : shipping.carrier} · Sabit ücret ${formatTRY(shipping.flatKurus)} · ${formatTRY(shipping.freeOverKurus)} üzeri ücretsiz`} />
      <Panel title="Kargoya hazırlanacak">
        <Table head={["Sipariş", "Müşteri", "Tutar", "Durum", "İşlem"]} rows={toShip.map((o) => [<><strong>{o.number}</strong></>, o.customer.name, formatTRY(o.totalKurus), <Pill key="s">{ORDER_LABELS[o.status]}</Pill>, <Link key="l" className="mini" href={`/admin/siparisler/${o.id}`}>Kargola</Link>])} empty="Bekleyen gönderi yok." />
      </Panel>
      <Panel title="Yoldaki gönderiler">
        <Table head={["Sipariş", "Firma", "Takip no", "Durum", "İşlem"]} rows={inTransit.map((s) => [s.order.number, carrierName(s.carrier), s.trackingNo ?? "—", <Pill key="s" tone={s.status === "EXCEPTION" ? "bad" : undefined}>{SHIPMENT_LABELS[s.status]}</Pill>, <Link key="l" className="mini" href={`/admin/siparisler/${s.orderId}`}>Güncelle</Link>])} empty="Yolda gönderi yok." />
      </Panel>
      <Panel title="İade ve değişim talepleri" actions={<Link className="mini primary" href="/admin/kargo/iadeler">Talepleri aç</Link>}>
        <p>{openReturns ? <><strong>{openReturns}</strong> talep işlem bekliyor.</> : "İşlem bekleyen talep yok."} Onay, ürün kontrolü, karar ve iade kuralları bu ekrandadır.</p>
      </Panel>
      <Panel title="Para iadeleri">
        <Table head={["Tarih", "Sipariş", "Tutar", "Gerekçe", "Durum"]} rows={refunds.map((r) => [r.createdAt.toLocaleDateString("tr-TR"), <Link key="l" href={`/admin/siparisler/${r.orderId}`}>{r.order.number}</Link>, formatTRY(r.amountKurus), r.reason, <Pill key="s" tone={r.status === "COMPLETED" ? "ok" : ["PROVIDER_PENDING", "FAILED", "UNKNOWN"].includes(r.status) ? "bad" : undefined}>{REFUND_STATUS[r.status] ?? r.status}</Pill>])} />
      </Panel>
      <p className="small muted">Kargo ücretleri ve ücretsiz kargo eşiği “Yetkiler ve ayarlar” ekranından yönetilir.</p>
    </>
  );
}
