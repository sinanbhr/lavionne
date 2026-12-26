import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/lib/admin-auth";
import { can } from "@/lib/rbac";
import { formatTRY } from "@/lib/money";
import { getSetting } from "@/lib/settings";
import { AdminHeader } from "@/components/admin/Header";
import { Panel, Pill, Table, type SP } from "@/components/admin/ui";
import { RETURN_REASONS, RETURN_STATUS_LABEL, DECISION_LABEL } from "@/lib/services/returns";
import { saveRules } from "./actions";

const TABS = [
  { k: "acik", label: "Bekleyenler", where: { status: { in: ["REQUESTED", "APPROVED", "RECEIVED"] } } },
  { k: "itiraz", label: "İtirazlar", where: { objection: { not: null }, objectionReply: null } },
  { k: "sonuc", label: "Sonuçlananlar", where: { status: { in: ["RESOLVED", "REJECTED", "CANCELLED"] } } },
  { k: "tum", label: "Tümü", where: {} },
] as const;

export default async function Returns({ searchParams }: { searchParams: SP }) {
  const ctx = await requireStaffPage("orders");
  const sp = await searchParams;
  const tab = TABS.find((t) => t.k === sp.durum) ?? TABS[0];
  const [list, counts, rules] = await Promise.all([
    db.returnRequest.findMany({ where: { ...(tab.where as Prisma.ReturnRequestWhereInput), order: { isTest: false } }, orderBy: { requestedAt: "desc" }, take: 200, include: { order: { select: { number: true, isTest: true, customer: { select: { name: true } } } } } }),
    Promise.all(TABS.map((t) => db.returnRequest.count({ where: { ...(t.where as Prisma.ReturnRequestWhereInput), order: { isTest: false } } }))),
    getSetting("returns"),
  ]);
  const back = "/admin/kargo/iadeler";
  const canSettings = can(ctx.staff.role, ctx.staff.permissions, "settings");
  return (
    <>
      <AdminHeader title="İade ve değişim talepleri" sp={sp} desc="Talep → onay → ürün teslim alma ve kontrol → karar (tam iade, kısmi iade, değişim, ret). Her adım kayıt altına alınır ve müşteriye e-postayla bildirilir." />
      <div className="btnrow" style={{ marginBottom: 14 }}>
        <Link className="mini" href="/admin/kargo">← Kargo ve iade</Link>
        {TABS.map((t, i) => <Link key={t.k} className={`mini${t.k === tab.k ? " primary" : ""}`} aria-current={t.k === tab.k ? "page" : undefined} href={`${back}?durum=${t.k}`}>{t.label} ({counts[i]})</Link>)}
      </div>
      <Panel title={tab.label}>
        <Table head={["Talep", "Sipariş", "Müşteri", "Tür / sebep", "Durum", "Tarih", ""]} rows={list.map((r) => [
          <strong key="n">{r.number}</strong>,
          <>{r.order.number}</>,
          r.order.customer.name,
          <>{r.type === "EXCHANGE" ? "Değişim" : "İade"}<br /><small>{RETURN_REASONS[r.reason as keyof typeof RETURN_REASONS]?.label ?? r.reason}{r.usage === "USED" ? " · kullanılmış" : ""}</small></>,
          <><Pill key="s" tone={r.status === "RESOLVED" ? "ok" : r.status === "REJECTED" ? "bad" : undefined}>{RETURN_STATUS_LABEL[r.status]}</Pill>{r.decision ? <><br /><small>{DECISION_LABEL[r.decision]}{r.refundKurus ? ` · ${formatTRY(r.refundKurus)}` : ""}</small></> : null}{r.objection && !r.objectionReply ? <> <Pill tone="bad">İtiraz</Pill></> : null}</>,
          r.requestedAt.toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" }),
          <Link key="l" className="mini" href={`${back}/${r.id}`}>Aç</Link>,
        ])} empty="Bu listede talep yok." />
      </Panel>

      <Panel title="İade kuralları">
        {canSettings ? (
          <details className="lv-adv" id="kurallar"><summary>Kuralları düzenle</summary>
            <form className="vform" action={saveRules}>
              <input type="hidden" name="_back" value={`${back}#kurallar`} />
              <label className="check"><input type="checkbox" name="enabled" defaultChecked={rules.enabled} /> Müşteriler hesabından iade / değişim talebi oluşturabilsin</label>
              <label>Koşulsuz iade (cayma) süresi, gün<input type="number" name="windowDays" min={14} max={365} defaultValue={rules.windowDays} required /><small>Yasal en az 14 gün, teslimattan itibaren. Kusurlu ürünlerde süre şartı aranmaz.</small></label>
              <label className="check"><input type="checkbox" name="exchangeEnabled" defaultChecked={rules.exchangeEnabled} /> Ürün değişimi kabul edilsin</label>
              <label className="check"><input type="checkbox" name="photoRequiredForDamage" defaultChecked={rules.photoRequiredForDamage} /> Hasar / kusur bildiriminde fotoğraf zorunlu</label>
              <label>Anlaşmalı iade kargo firması<input name="carrierName" defaultValue={rules.carrierName} placeholder="Örn. Yurtiçi Kargo" /></label>
              <label>Anlaşma / iade kodu<input name="returnCode" defaultValue={rules.returnCode} /></label>
              <label>İade gönderim adresi<textarea name="returnAddress" defaultValue={rules.returnAddress} placeholder="Boş bırakılırsa şirket bilgilerindeki adres kullanılır" /></label>
              <label>Müşteriye gönderim talimatı<textarea name="instructions" defaultValue={rules.instructions} /></label>
              <label>Kullanılmış ürün uyarısı (talep formunda gösterilir)<textarea name="usedNotice" defaultValue={rules.usedNotice} /></label>
              <button className="btn">Kaydet</button>
            </form>
          </details>
        ) : null}
        <p className="small muted">Şu an: talepler {rules.enabled ? "açık" : "kapalı"} · cayma süresi {rules.windowDays} gün · değişim {rules.exchangeEnabled ? "açık" : "kapalı"} · iade kargosu {rules.carrierName || "belirtilmedi"}. Kişiye özel ürünler, ürün düzenleme ekranındaki “İade edilebilir” kutusuyla işaretlenir. Yasal metinler avukat onayından geçmelidir.</p>
      </Panel>
    </>
  );
}
