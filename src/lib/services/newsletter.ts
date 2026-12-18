import type { Prisma } from "@prisma/client";
import { db } from "../db";
import { enqueue } from "../jobs";
import { siteUrl } from "../env";
import { sendEmail } from "../integrations/messaging";
import { available, publishedWhere } from "./catalog";
import { renderCampaign, type CampaignContent, type CampaignProduct } from "./email-layout";

export const AUDIENCES: Record<string, { label: string; hint: string }> = {
  ALL: { label: "Tüm onaylı aboneler", hint: "Bülten aboneliğini e-postayla onaylamış herkes" },
  CIRCLE: { label: "Circle üyeleri", hint: "Onaylı aboneler içinden mağazada hesabı olanlar" },
  BUYERS: { label: "Daha önce alışveriş yapanlar", hint: "Onaylı aboneler içinden en az bir ödenmiş siparişi olanlar" },
  NON_BUYERS: { label: "Henüz alışveriş yapmayanlar", hint: "Onaylı aboneler içinden hiç siparişi olmayanlar (ilk alışveriş kampanyaları için)" },
};
export const CAMPAIGN_STATUS: Record<string, string> = { DRAFT: "Taslak", SCHEDULED: "Zamanlandı", SENDING: "Gönderiliyor", SENT: "Gönderildi", CANCELLED: "İptal edildi" };
const BATCH = 40;

async function buyerEmails(): Promise<string[]> {
  const rows = await db.$queryRaw<{ email: string }[]>`SELECT DISTINCT lower(c."email") AS email FROM "Customer" c JOIN "Order" o ON o."customerId" = c.id WHERE o."paidAt" IS NOT NULL AND o."isTest" = false AND o."isDemo" = false`;
  return rows.map((r) => r.email);
}

/** Hedef kitle: her zaman yalnızca SUBSCRIBED (çift onaylı) aboneler. */
export async function audienceWhere(audience: string): Promise<Prisma.NewsletterSubscriberWhereInput> {
  const base: Prisma.NewsletterSubscriberWhereInput = { status: "SUBSCRIBED" };
  if (audience === "CIRCLE") {
    const rows = await db.customer.findMany({ where: { isDemo: false }, select: { email: true } });
    return { ...base, email: { in: rows.map((r) => r.email.toLowerCase()) } };
  }
  if (audience === "BUYERS") return { ...base, email: { in: await buyerEmails() } };
  if (audience === "NON_BUYERS") return { ...base, email: { notIn: await buyerEmails() } };
  return base;
}
export async function audienceCount(audience: string) { return db.newsletterSubscriber.count({ where: await audienceWhere(audience) }); }

export async function campaignProducts(ids: string[]): Promise<CampaignProduct[]> {
  if (!ids.length) return [];
  const ps = await db.product.findMany({ where: { ...publishedWhere(), id: { in: ids } }, include: { variants: { where: { active: true }, orderBy: { sortOrder: "asc" } }, images: { orderBy: { sortOrder: "asc" }, take: 1, include: { media: true } } } });
  return ids.map((id) => ps.find((p) => p.id === id)).filter((p): p is NonNullable<typeof p> => !!p).map((p) => {
    const v = p.variants.find((x) => available(x) > 0) ?? p.variants[0];
    return { name: p.name, priceKurus: v ? v.salePriceKurus ?? v.priceKurus : 0, compareKurus: v?.salePriceKurus ? v.priceKurus : null, image: p.images[0]?.media.url ?? null, url: `/urun/${p.slug}` };
  });
}

type CampaignRow = Prisma.NewsletterCampaignGetPayload<object>;
export async function contentOf(c: Pick<CampaignRow, "eyebrow" | "heading" | "body" | "preheader" | "heroUrl" | "productIds" | "ctaLabel" | "ctaUrl">): Promise<CampaignContent> {
  return { eyebrow: c.eyebrow, heading: c.heading, body: c.body, preheader: c.preheader, heroUrl: c.heroUrl, products: await campaignProducts(c.productIds), ctaLabel: c.ctaLabel, ctaUrl: c.ctaUrl };
}

/** Yalnızca kendi alan adımıza yönlendirme (açık yönlendirme açığı olmasın). */
export function safeTarget(u: string | null): string {
  const site = siteUrl();
  if (!u) return site;
  try { const t = new URL(u, site); return t.origin === new URL(site).origin ? t.toString() : site; } catch { return site; }
}
const utm = (u: string, c: { id: string; name: string }) => {
  const t = new URL(u); if (!t.searchParams.has("utm_source")) { t.searchParams.set("utm_source", "bulten"); t.searchParams.set("utm_medium", "email"); t.searchParams.set("utm_campaign", c.name.slice(0, 60)); }
  return t.toString();
};

/** Önizleme / test gönderimi (takipsiz). */
export async function renderPreview(c: CampaignRow, preview = true) {
  return renderCampaign(await contentOf(c), { unsubUrl: `${siteUrl()}/hesabim/izinler`, preview });
}

export async function sendTest(c: CampaignRow, to: string) {
  const { html, text } = await renderPreview(c, false);
  return sendEmail(to, `[TEST] ${c.subject}`, html, text);
}

/** Gönderimi başlatır: alıcı listesini o anki onaylı abonelerden dondurur ve ilk partiyi kuyruğa alır. */
export async function startCampaign(id: string) {
  const c = await db.newsletterCampaign.findUniqueOrThrow({ where: { id } });
  if (!["DRAFT", "SCHEDULED"].includes(c.status)) return c;
  const subs = await db.newsletterSubscriber.findMany({ where: await audienceWhere(c.audience), select: { id: true, email: true } });
  await db.newsletterDelivery.createMany({ data: subs.map((s) => ({ campaignId: id, subscriberId: s.id, email: s.email })), skipDuplicates: true });
  const recipients = await db.newsletterDelivery.count({ where: { campaignId: id } });
  const upd = await db.newsletterCampaign.update({ where: { id }, data: { status: recipients ? "SENDING" : "SENT", startedAt: new Date(), recipients, ...(recipients ? {} : { sentAt: new Date() }) } });
  if (recipients) await enqueue("newsletter.batch", { campaignId: id }, { dedupeKey: `nlb:${id}:0` });
  return upd;
}

export async function processBatch(campaignId: string) {
  const c = await db.newsletterCampaign.findUniqueOrThrow({ where: { id: campaignId } });
  if (c.status !== "SENDING") return;
  const content = await contentOf(c);
  const batch = await db.newsletterDelivery.findMany({ where: { campaignId, status: "QUEUED" }, include: { subscriber: true }, take: BATCH, orderBy: { id: "asc" } });
  const site = siteUrl();
  for (const d of batch) {
    if (d.subscriber.status !== "SUBSCRIBED") { await db.newsletterDelivery.update({ where: { id: d.id }, data: { status: "SKIPPED", error: "Abonelikten ayrıldı" } }); continue; }
    const unsubUrl = `${site}/api/newsletter/ayril?t=${d.subscriber.unsubToken}`;
    const { html, text } = await renderCampaign(content, {
      unsubUrl, pixelUrl: `${site}/api/bulten/acilis/${d.id}`,
      linkWrap: (u) => `${site}/api/bulten/tik/${d.id}?u=${encodeURIComponent(utm(u, c))}`,
    });
    const r = await sendEmail(d.email, c.subject, html, text, { headers: { "List-Unsubscribe": `<${unsubUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } });
    const status = r.status === "SENT" ? "SENT" : r.status === "FAILED" ? "FAILED" : "SKIPPED";
    await db.newsletterDelivery.update({ where: { id: d.id }, data: { status, sentAt: status === "SENT" ? new Date() : null, error: status === "SENT" ? null : status === "SKIPPED" ? "E-posta ayarı yok; gönderilmedi (yalnızca kayda alındı)" : r.error ?? r.status } });
  }
  const [sent, failed, left] = await Promise.all([
    db.newsletterDelivery.count({ where: { campaignId, status: "SENT" } }),
    db.newsletterDelivery.count({ where: { campaignId, status: "FAILED" } }),
    db.newsletterDelivery.count({ where: { campaignId, status: "QUEUED" } }),
  ]);
  await db.newsletterCampaign.update({ where: { id: campaignId }, data: { sentCount: sent, failedCount: failed, ...(left ? {} : { status: "SENT", sentAt: new Date() }) } });
  if (left) await enqueue("newsletter.batch", { campaignId }, { dedupeKey: `nlb:${campaignId}:${sent + failed}`, runAt: new Date(Date.now() + 3000) });
}

export async function campaignStats(id: string) {
  const [opens, clicks, skipped] = await Promise.all([
    db.newsletterDelivery.count({ where: { campaignId: id, openedAt: { not: null } } }),
    db.newsletterDelivery.count({ where: { campaignId: id, clickedAt: { not: null } } }),
    db.newsletterDelivery.count({ where: { campaignId: id, status: "SKIPPED" } }),
  ]);
  return { opens, clicks, skipped };
}
