/**
 * İade ve değişim talepleri.
 * Akış: REQUESTED (müşteri) → APPROVED (personel ön onayı, ürün gönderilir) | REJECTED
 *       → RECEIVED (ürün geldi, kontrol listesi) → RESOLVED (tam iade / kısmi iade / ret / değişim).
 * Para iadesi kararı her zaman personelindir; kontrol sonucu ve gerekçe kayıt altına alınır.
 */
import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { UserError } from "../errors";
import { formatTRY } from "../money";
import { siteUrl } from "../env";
import { getSetting } from "../settings";
import { audit } from "../audit";
import { queueMessage } from "./notify";
import { createRefund, nextOrderNumber } from "./orders";

type Tx = Prisma.TransactionClient;

export const RETURN_REASONS = {
  VAZGECTIM: { label: "Vazgeçtim", defect: false },
  BEGENMEDIM: { label: "Beklediğim gibi değil", defect: false },
  HASARLI: { label: "Hasarlı ulaştı", defect: true },
  KUSURLU: { label: "Üretim kusuru var", defect: true },
  YANLIS_URUN: { label: "Yanlış ürün gönderildi", defect: true },
  DIGER: { label: "Diğer", defect: false },
} as const;
export type ReturnReason = keyof typeof RETURN_REASONS;
export const USAGE_LABEL = { UNUSED: "Kullanılmadı, ambalajı açılmadı", OPENED: "Ambalajı açıldı, kullanılmadı", USED: "Kullanıldı / yakıldı" } as const;
export type ReturnUsage = keyof typeof USAGE_LABEL;
export const RETURN_STATUS_LABEL: Record<string, string> = { REQUESTED: "İnceleniyor", APPROVED: "Onaylandı · ürünü gönderin", REJECTED: "Reddedildi", RECEIVED: "Ürün ulaştı · kontrol ediliyor", RESOLVED: "Sonuçlandı", CANCELLED: "İptal edildi" };
export const DECISION_LABEL: Record<string, string> = { FULL_REFUND: "Tam iade", PARTIAL_REFUND: "Kısmi iade (değer kaybı düşülerek)", REJECT: "İade kabul edilmedi", EXCHANGE: "Değişim" };
/** Ayıplı mal talepleri cayma süresinden bağımsızdır (TKHK: 2 yıl). */
const DEFECT_WINDOW_DAYS = 730;

export type ReturnLine = { orderItemId: string; qty: number; exchangeVariantId?: string | null };
export type Inspection = { complete: boolean; used: boolean; damaged: boolean; resellable: boolean; note: string; photos: string[]; by: string; at: string };

const asLines = (v: Prisma.JsonValue): ReturnLine[] => (Array.isArray(v) ? (v as unknown as ReturnLine[]) : []);
const link = (number: string) => `${siteUrl()}/hesabim/iadeler/${number}`;
const adminLink = (id: string) => `${siteUrl()}/admin/kargo/iadeler/${id}`;

async function nextReturnNumber(tx: Tx) {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO "OrderCounter" ("id","value") VALUES (2, 100001)
    ON CONFLICT ("id") DO UPDATE SET "value" = "OrderCounter"."value" + 1 RETURNING "value"`;
  return `IA-${rows[0]!.value}`;
}

async function notifyOwner(tx: Tx, ret: { id: string; number: string }, orderNo: string, customer: string, what: string) {
  const company = await getSetting("company");
  const to = (company.orderNotifyEmail || company.email).trim();
  if (!to) return;
  await queueMessage({ channel: "EMAIL", templateKey: "admin_return", to, vars: { talepNo: ret.number, siparisNo: orderNo, ad: customer, aciklama: what, link: adminLink(ret.id) }, dedupeKey: `admret:${ret.id}:${what}:${Date.now()}` }, tx);
}

/** Bir siparişin kalemleri için iade/değişim uygunluğu. */
export async function eligibility(orderId: string, now = new Date()) {
  const [order, settings, open] = await Promise.all([
    db.order.findUniqueOrThrow({ where: { id: orderId }, include: { items: true } }),
    getSetting("returns"),
    db.returnRequest.findMany({ where: { orderId, status: { notIn: ["REJECTED", "CANCELLED"] } } }),
  ]);
  const products = await db.product.findMany({ where: { id: { in: order.items.map((i) => i.productId) } }, select: { id: true, returnable: true } });
  const claimed = new Map<string, number>();
  for (const r of open) if (r.decision !== "REJECT") for (const l of asLines(r.items)) claimed.set(l.orderItemId, (claimed.get(l.orderItemId) ?? 0) + l.qty);
  const delivered = order.deliveredAt;
  const deadline = delivered ? new Date(delivered.getTime() + settings.windowDays * 864e5) : null;
  const defectDeadline = delivered ? new Date(delivered.getTime() + DEFECT_WINDOW_DAYS * 864e5) : null;
  const statusOk = ["DELIVERED", "PARTIALLY_REFUNDED"].includes(order.status) && !order.isExchange || (order.isExchange && order.status === "DELIVERED");
  const items = order.items.map((i) => {
    const returnable = products.find((p) => p.id === i.productId)?.returnable ?? true;
    const max = Math.max(0, i.quantity - i.refundedQty - (claimed.get(i.id) ?? 0));
    return { item: i, returnable, max };
  });
  const withinWindow = !!deadline && now <= deadline;
  const withinDefect = !!defectDeadline && now <= defectDeadline;
  return {
    order, settings, items, deadline, withinWindow, withinDefect,
    canRequest: settings.enabled && statusOk && withinDefect && items.some((x) => x.max > 0),
  };
}

export async function createReturnRequest(customerId: string, orderNumber: string, input: {
  type: "RETURN" | "EXCHANGE"; reason: ReturnReason; usage: ReturnUsage; note?: string; lines: ReturnLine[]; photos: string[];
}) {
  const order = await db.order.findFirst({ where: { number: orderNumber, customerId }, include: { customer: true } });
  if (!order) throw new UserError("Sipariş bulunamadı");
  const el = await eligibility(order.id);
  if (!el.canRequest) throw new UserError("Bu sipariş için iade veya değişim talebi oluşturulamıyor");
  const reason = RETURN_REASONS[input.reason];
  if (!reason) throw new UserError("Lütfen bir sebep seçin");
  if (!reason.defect && !el.withinWindow) throw new UserError(`Cayma süresi (${el.settings.windowDays} gün) doldu. Ürün kusurlu ya da hasarlıysa sebep olarak bunu seçin.`);
  if (input.type === "EXCHANGE" && !el.settings.exchangeEnabled) throw new UserError("Değişim şu an kabul edilmiyor");
  if (reason.defect && el.settings.photoRequiredForDamage && input.photos.length === 0) throw new UserError("Hasar veya kusur bildirimi için en az bir fotoğraf ekleyin");
  const lines = input.lines.filter((l) => l.qty > 0);
  if (!lines.length) throw new UserError("En az bir ürün ve adet seçin");
  for (const l of lines) {
    const it = el.items.find((x) => x.item.id === l.orderItemId);
    if (!it) throw new UserError("Geçersiz ürün");
    if (!it.returnable && !reason.defect) throw new UserError(`${it.item.productName} kişiye özel üretildiği için iade edilemez (kusurlu/hasarlıysa sebep olarak bunu seçin)`);
    if (l.qty > it.max) throw new UserError(`${it.item.productName} için en fazla ${it.max} adet seçebilirsiniz`);
    if (input.type === "EXCHANGE") {
      if (!l.exchangeVariantId) throw new UserError(`${it.item.productName} için değişim yapılacak ürünü seçin`);
      const v = await db.productVariant.findUnique({ where: { id: l.exchangeVariantId }, include: { product: true } });
      if (!v || !v.active || v.product.status !== "PUBLISHED" || v.product.archivedAt) throw new UserError("Seçilen değişim ürünü satışta değil");
      if ((v.salePriceKurus ?? v.priceKurus) > it.item.unitPriceKurus) throw new UserError("Değişim ürünü, iade edilen ürünün fiyatını aşamaz");
      if (v.stock - v.reserved < l.qty) throw new UserError(`${v.product.name} için yeterli stok yok`);
    } else l.exchangeVariantId = null;
  }
  return db.$transaction(async (tx) => {
    const number = await nextReturnNumber(tx);
    const ret = await tx.returnRequest.create({
      data: { number, orderId: order.id, customerId, type: input.type, reason: input.reason, usage: input.usage, note: input.note?.slice(0, 1000) || null, photos: input.photos.slice(0, 6), items: lines },
    });
    await tx.returnEvent.create({ data: { returnId: ret.id, kind: "status", message: `${input.type === "EXCHANGE" ? "Değişim" : "İade"} talebi oluşturuldu (${reason.label}).`, actor: "customer" } });
    await tx.orderEvent.create({ data: { orderId: order.id, kind: "note", message: `${number} ${input.type === "EXCHANGE" ? "değişim" : "iade"} talebi (${reason.label})`, actor: "customer" } });
    await queueMessage({ channel: "EMAIL", templateKey: "return_requested", to: order.customer.email, vars: { ad: order.customer.name, siparisNo: order.number, talepNo: number, link: link(number) }, dedupeKey: `ret:${ret.id}:req` }, tx);
    await notifyOwner(tx, ret, order.number, order.customer.name, `Yeni ${input.type === "EXCHANGE" ? "değişim" : "iade"} talebi`);
    return ret;
  });
}

async function load(id: string) {
  const r = await db.returnRequest.findUnique({ where: { id }, include: { order: { include: { customer: true, items: true } } } });
  if (!r) throw new UserError("Talep bulunamadı");
  return r;
}

export function returnInstructions(s: Awaited<ReturnType<typeof getSetting<"returns">>>, companyAddress: string) {
  return [
    s.carrierName ? `Kargo firması: ${s.carrierName}` : "",
    s.returnCode ? `Anlaşma / iade kodu: ${s.returnCode} (kargo ücreti size yansımaz)` : "Kargo ücreti size yansımaz.",
    `Gönderim adresi: ${s.returnAddress || companyAddress || "Kısa süre içinde ayrıca bildirilecektir."}`,
    s.instructions,
  ].filter(Boolean).join("\n");
}

export async function approveReturn(id: string, staffId: string, note: string) {
  const r = await load(id);
  if (r.status !== "REQUESTED") throw new UserError("Yalnızca incelemedeki talepler onaylanabilir");
  const [s, company] = await Promise.all([getSetting("returns"), getSetting("company")]);
  const text = returnInstructions(s, company.address);
  await db.$transaction(async (tx) => {
    await tx.returnRequest.update({ where: { id }, data: { status: "APPROVED", approvedAt: new Date(), staffNote: note || null } });
    await tx.returnEvent.create({ data: { returnId: id, kind: "status", message: `Talebiniz onaylandı. Ürünü gönderebilirsiniz.\n${text}${note ? `\nNot: ${note}` : ""}`, actor: `staff:${staffId}` } });
    await queueMessage({ channel: "EMAIL", templateKey: "return_approved", to: r.order.customer.email, vars: { ad: r.order.customer.name, siparisNo: r.order.number, talepNo: r.number, aciklama: note ? `${text}\n\nNot: ${note}` : text, link: link(r.number) }, dedupeKey: `ret:${id}:ok` }, tx);
  });
  await audit({ staffId, action: "return.approve", entity: "ReturnRequest", entityId: id, after: { note } });
}

export async function rejectReturn(id: string, staffId: string, reason: string) {
  if (!reason.trim()) throw new UserError("Ret gerekçesi zorunlu");
  const r = await load(id);
  if (r.status !== "REQUESTED") throw new UserError("Yalnızca incelemedeki talepler bu adımda reddedilebilir");
  await db.$transaction(async (tx) => {
    await tx.returnRequest.update({ where: { id }, data: { status: "REJECTED", staffNote: reason, resolvedAt: new Date() } });
    await tx.returnEvent.create({ data: { returnId: id, kind: "status", message: `Talep onaylanmadı. Gerekçe: ${reason}`, actor: `staff:${staffId}` } });
    await queueMessage({ channel: "EMAIL", templateKey: "return_rejected", to: r.order.customer.email, vars: { ad: r.order.customer.name, siparisNo: r.order.number, talepNo: r.number, aciklama: reason, link: link(r.number) }, dedupeKey: `ret:${id}:rej` }, tx);
  });
  await audit({ staffId, action: "return.reject", entity: "ReturnRequest", entityId: id, reason });
}

export async function receiveReturn(id: string, staffId: string, ins: Omit<Inspection, "by" | "at">) {
  const r = await load(id);
  if (!["REQUESTED", "APPROVED"].includes(r.status)) throw new UserError("Bu talep için teslim alma yapılamaz");
  if ((ins.used || ins.damaged) && !ins.note.trim()) throw new UserError("Kullanılmış veya hasarlı ürün için kontrol notu yazın");
  const inspection: Inspection = { ...ins, by: staffId, at: new Date().toISOString() };
  await db.$transaction(async (tx) => {
    await tx.returnRequest.update({ where: { id }, data: { status: "RECEIVED", receivedAt: new Date(), inspection } });
    await tx.returnEvent.create({ data: { returnId: id, kind: "status", message: "Ürününüz bize ulaştı ve kontrol ediliyor.", actor: `staff:${staffId}` } });
    await tx.returnEvent.create({ data: { returnId: id, kind: "note", public: false, message: `Kontrol: ${ins.complete ? "eksiksiz" : "EKSİK"} · ${ins.used ? "KULLANILMIŞ" : "kullanılmamış"} · ${ins.damaged ? "HASARLI" : "hasarsız"} · ${ins.resellable ? "satışa uygun" : "satışa uygun değil"}${ins.note ? ` · ${ins.note}` : ""}`, actor: `staff:${staffId}` } });
    await queueMessage({ channel: "EMAIL", templateKey: "return_received", to: r.order.customer.email, vars: { ad: r.order.customer.name, siparisNo: r.order.number, talepNo: r.number, link: link(r.number) }, dedupeKey: `ret:${id}:rcv` }, tx);
  });
  await audit({ staffId, action: "return.receive", entity: "ReturnRequest", entityId: id, after: inspection });
}

async function createExchangeOrder(tx: Tx, r: Awaited<ReturnType<typeof load>>, lines: ReturnLine[], staffId: string) {
  const o = r.order;
  const picks: { v: Prisma.ProductVariantGetPayload<{ include: { product: { include: { images: { include: { media: true } } } } } }>; qty: number; orig: (typeof o.items)[number] }[] = [];
  for (const l of lines) {
    if (!l.exchangeVariantId) continue;
    const v = await tx.productVariant.findUnique({ where: { id: l.exchangeVariantId }, include: { product: { include: { images: { include: { media: true }, orderBy: { sortOrder: "asc" }, take: 1 } } } } });
    const orig = o.items.find((i) => i.id === l.orderItemId);
    if (!v || !orig) throw new UserError("Değişim ürünü bulunamadı");
    const avail = await tx.productVariant.updateMany({ where: { id: v.id, stock: { gte: l.qty } }, data: { stock: { decrement: l.qty } } });
    if (avail.count !== 1) throw new UserError(`${v.product.name} için yeterli stok yok`);
    await tx.stockMovement.create({ data: { variantId: v.id, type: "SALE", quantity: -l.qty, reason: `Değişim ${r.number}`, staffId } });
    picks.push({ v, qty: l.qty, orig });
  }
  if (!picks.length) throw new UserError("Değişim ürünü seçilmemiş");
  const value = picks.reduce((s, p) => s + (p.v.salePriceKurus ?? p.v.priceKurus) * p.qty, 0);
  const number = await nextOrderNumber(tx);
  const ex = await tx.order.create({
    data: {
      number, customerId: o.customerId, status: "PAID", idempotencyKey: `exchange:${r.id}`, isExchange: true, isTest: o.isTest, isDemo: o.isDemo,
      subtotalKurus: value, discountKurus: value, taxKurus: 0, totalKurus: 0, shippingKurus: 0,
      shippingAddress: o.shippingAddress as Prisma.InputJsonValue, billing: o.billing as Prisma.InputJsonValue, invoiceType: o.invoiceType,
      pricingSnapshot: { exchangeOf: o.number, returnRequest: r.number }, note: `Değişim siparişi · ${o.number} / ${r.number}`, paidAt: new Date(),
      items: { create: picks.map((p) => {
        const unit = p.v.salePriceKurus ?? p.v.priceKurus;
        return { productId: p.v.productId, variantId: p.v.id, productName: p.v.product.name, variantName: p.v.name, sku: p.v.sku, imageUrl: p.v.product.images[0]?.media.url ?? null, unitPriceKurus: unit, quantity: p.qty, discountKurus: unit * p.qty, taxRateBps: p.v.product.taxRateBps, taxKurus: 0, lineTotalKurus: 0 };
      }) },
    },
  });
  await tx.stockMovement.updateMany({ where: { reason: `Değişim ${r.number}`, orderId: null }, data: { orderId: ex.id } });
  await tx.orderEvent.create({ data: { orderId: ex.id, kind: "status", to: "PAID", message: `Değişim siparişi oluşturuldu (${o.number} · ${r.number}). Ücretsiz; fatura muhasebe kararına göre düzenlenir.`, actor: `staff:${staffId}` } });
  // Değişimde fiyat farkı varsa (yeni ürün daha ucuz) fark iade edilir
  const returnedValue = picks.reduce((s, p) => s + Math.round((p.orig.lineTotalKurus * p.qty) / p.orig.quantity), 0);
  return { ex, diff: Math.max(0, returnedValue - value) };
}

export async function decideReturn(id: string, staffId: string, d: { decision: "FULL_REFUND" | "PARTIAL_REFUND" | "REJECT" | "EXCHANGE"; deductionKurus?: number; note: string; restock: boolean }) {
  const r = await load(id);
  if (r.status !== "RECEIVED") throw new UserError("Karar vermek için önce ürünü teslim alıp kontrol edin");
  const note = d.note.trim();
  if ((d.decision === "REJECT" || d.decision === "PARTIAL_REFUND") && !note) throw new UserError("Bu karar için müşteriye iletilecek gerekçeyi yazın");
  if (d.decision === "PARTIAL_REFUND" && !(d.deductionKurus && d.deductionKurus > 0)) throw new UserError("Kısmi iade için düşülecek tutarı girin");
  if (d.decision === "EXCHANGE" && r.type !== "EXCHANGE") throw new UserError("Müşteri değişim istemedi; iade kararı verin");
  const lines = asLines(r.items);
  let customerText = "";
  let refundKurus = 0;
  const result = await db.$transaction(async (tx) => {
    let refundId: string | null = null; let exchangeOrderId: string | null = null;
    if (d.decision === "FULL_REFUND" || d.decision === "PARTIAL_REFUND") {
      const ref = await createRefund(r.orderId, lines.map((l) => ({ orderItemId: l.orderItemId, qty: l.qty })), `${r.number} · ${DECISION_LABEL[d.decision]}`, d.restock, staffId, { deductionKurus: d.decision === "PARTIAL_REFUND" ? d.deductionKurus : 0, returnRequestId: r.id, tx });
      refundId = ref.id; refundKurus = ref.amountKurus;
      customerText = d.decision === "FULL_REFUND"
        ? `İadeniz onaylandı. ${formatTRY(ref.amountKurus)} ödeme yaptığınız karta iade ediliyor.`
        : `Ürün kontrolünde değer kaybı tespit edildi: ${note}\n${formatTRY(d.deductionKurus!)} düşülerek ${formatTRY(ref.amountKurus)} ödeme yaptığınız karta iade ediliyor. Bu karara hesabınızdan itiraz edebilirsiniz.`;
    } else if (d.decision === "EXCHANGE") {
      if (d.restock) for (const l of lines) {
        const it = r.order.items.find((i) => i.id === l.orderItemId)!;
        await tx.productVariant.update({ where: { id: it.variantId }, data: { stock: { increment: l.qty } } });
        await tx.stockMovement.create({ data: { variantId: it.variantId, type: "RETURN", quantity: l.qty, orderId: r.orderId, reason: `Değişim iadesi ${r.number}`, staffId } });
      }
      const { ex, diff } = await createExchangeOrder(tx, r, lines, staffId);
      exchangeOrderId = ex.id;
      if (diff > 0) {
        const ref = await tx.refund.create({ data: { orderId: r.orderId, amountKurus: diff, items: [], reason: `${r.number} · değişim fiyat farkı`, status: "APPROVED", restock: false, staffId, returnRequestId: r.id } });
        refundId = ref.id; refundKurus = diff;
      }
      customerText = `Değişiminiz onaylandı. Yeni ürününüz ${ex.number} numaralı siparişle hazırlanıp kargoya verilecek.${diff > 0 ? ` Aradaki ${formatTRY(diff)} fark kartınıza iade ediliyor.` : ""}`;
    } else {
      customerText = `Ürün kontrolü sonucunda iadeniz kabul edilemedi.\nGerekçe: ${note}\nÜrününüz size geri gönderilecektir. Bu karara hesabınızdan itiraz edebilirsiniz.`;
    }
    if (note && d.decision !== "REJECT" && d.decision !== "PARTIAL_REFUND") customerText += `\nNot: ${note}`;
    const upd = await tx.returnRequest.update({ where: { id }, data: { status: "RESOLVED", resolvedAt: new Date(), decision: d.decision, deductionKurus: d.decision === "PARTIAL_REFUND" ? d.deductionKurus ?? 0 : 0, refundKurus, decisionNote: note || null, decidedById: staffId, refundId, exchangeOrderId } });
    await tx.returnEvent.create({ data: { returnId: id, kind: "status", message: customerText, actor: `staff:${staffId}` } });
    await tx.orderEvent.create({ data: { orderId: r.orderId, kind: "note", message: `${r.number}: ${DECISION_LABEL[d.decision]}${refundKurus ? ` · ${formatTRY(refundKurus)}` : ""}${note ? ` · ${note}` : ""}`, actor: `staff:${staffId}` } });
    await queueMessage({ channel: "EMAIL", templateKey: "return_resolved", to: r.order.customer.email, vars: { ad: r.order.customer.name, siparisNo: r.order.number, talepNo: r.number, aciklama: customerText, link: link(r.number) }, dedupeKey: `ret:${id}:res` }, tx);
    return { upd, refundId };
  });
  if (result.refundId) {
    const { enqueue } = await import("../jobs");
    await enqueue("refund.process", { refundId: result.refundId }, { dedupeKey: `refund:${result.refundId}` });
    await enqueue("invoice.refund", { orderId: r.orderId, refundId: result.refundId }, { dedupeKey: `invref:${result.refundId}` });
  }
  await audit({ staffId, action: "return.decide", entity: "ReturnRequest", entityId: id, after: d, reason: note });
  return result.upd;
}

export async function cancelReturnByCustomer(customerId: string, number: string) {
  const r = await db.returnRequest.findFirst({ where: { number, customerId } });
  if (!r) throw new UserError("Talep bulunamadı");
  if (!["REQUESTED", "APPROVED"].includes(r.status)) throw new UserError("Ürün bize ulaştıktan sonra talep iptal edilemez");
  await db.returnRequest.update({ where: { id: r.id }, data: { status: "CANCELLED", resolvedAt: new Date() } });
  await db.returnEvent.create({ data: { returnId: r.id, kind: "status", message: "Talebi iptal ettiniz.", actor: "customer" } });
}

export async function objectReturn(customerId: string, number: string, text: string) {
  const t = text.trim();
  if (t.length < 10) throw new UserError("İtiraz gerekçenizi en az birkaç cümleyle yazın");
  const r = await db.returnRequest.findFirst({ where: { number, customerId }, include: { order: { include: { customer: true } } } });
  if (!r) throw new UserError("Talep bulunamadı");
  if (r.status !== "RESOLVED" || !["REJECT", "PARTIAL_REFUND"].includes(r.decision ?? "")) throw new UserError("Bu talep için itiraz edilemez");
  if (r.objection) throw new UserError("Bu talep için zaten itirazınız var");
  await db.$transaction(async (tx) => {
    await tx.returnRequest.update({ where: { id: r.id }, data: { objection: t.slice(0, 2000), objectionAt: new Date() } });
    await tx.returnEvent.create({ data: { returnId: r.id, kind: "objection", message: `İtirazınız alındı: ${t.slice(0, 2000)}`, actor: "customer" } });
    await notifyOwner(tx, r, r.order.number, r.order.customer.name, "Karara itiraz edildi");
  });
}

export async function replyObjection(id: string, staffId: string, text: string) {
  const t = text.trim();
  if (!t) throw new UserError("Yanıt yazın");
  const r = await load(id);
  if (!r.objection) throw new UserError("Bu talepte itiraz yok");
  await db.$transaction(async (tx) => {
    await tx.returnRequest.update({ where: { id }, data: { objectionReply: t } });
    await tx.returnEvent.create({ data: { returnId: id, kind: "objection", message: `İtirazınıza yanıt: ${t}`, actor: `staff:${staffId}` } });
    await queueMessage({ channel: "EMAIL", templateKey: "return_resolved", to: r.order.customer.email, vars: { ad: r.order.customer.name, siparisNo: r.order.number, talepNo: r.number, aciklama: `İtirazınıza yanıt:\n${t}`, link: link(r.number) }, dedupeKey: `ret:${id}:obj` }, tx);
  });
  await audit({ staffId, action: "return.objection.reply", entity: "ReturnRequest", entityId: id, reason: t });
}
