"use server";
import { db } from "@/lib/db";
import { adminAction, bool, str, optStr } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { UserError } from "@/lib/errors";
import { enqueue } from "@/lib/jobs";
import { rateLimit } from "@/lib/rate-limit";
import { AUDIENCES, audienceCount, sendTest, startCampaign } from "@/lib/services/newsletter";

export const unsubscribe = adminAction("marketing", async (fd, { staff }) => {
  const id = str(fd, "id");
  await db.newsletterSubscriber.update({ where: { id }, data: { status: "UNSUBSCRIBED", unsubscribedAt: new Date() } });
  await audit({ staffId: staff.id, action: "newsletter.unsubscribe", entity: "NewsletterSubscriber", entityId: id });
  return "Abonelik sonlandırıldı";
});

function fields(fd: FormData) {
  const name = str(fd, "name"), subject = str(fd, "subject"), heading = str(fd, "heading"), body = str(fd, "body");
  if (!name || !subject || !heading || !body) throw new UserError("Kampanya adı, konu, başlık ve metin zorunlu");
  if (subject.length > 150) throw new UserError("Konu en fazla 150 karakter olmalı");
  const audience = str(fd, "audience") || "ALL";
  if (!AUDIENCES[audience]) throw new UserError("Geçersiz hedef kitle");
  const productIds = fd.getAll("productIds").map(String).filter(Boolean).slice(0, 6);
  const ctaUrl = optStr(fd, "ctaUrl");
  if (ctaUrl && !/^\/(?!\/)/.test(ctaUrl) && !/^https:\/\//.test(ctaUrl)) throw new UserError("Düğme bağlantısı / ile başlayan site içi bir adres olmalı (örn. /urunler)");
  const heroUrl = optStr(fd, "heroUrl");
  return { name, subject, heading, body, audience, productIds, ctaUrl, heroUrl, preheader: optStr(fd, "preheader"), eyebrow: str(fd, "eyebrow") || "THE LAVIONNE LETTER", ctaLabel: optStr(fd, "ctaLabel") };
}

async function editable(id: string) {
  const c = await db.newsletterCampaign.findUniqueOrThrow({ where: { id } });
  if (!["DRAFT", "SCHEDULED"].includes(c.status)) throw new UserError("Gönderilmiş kampanya düzenlenemez; kopyalayıp yenisini oluşturun");
  return c;
}

export const saveCampaign = adminAction("marketing", async (fd, { staff }) => {
  const id = optStr(fd, "id");
  const data = fields(fd);
  if (id) {
    await editable(id);
    await db.newsletterCampaign.update({ where: { id }, data });
    await audit({ staffId: staff.id, action: "newsletter.campaign.update", entity: "NewsletterCampaign", entityId: id });
    return { message: "Taslak kaydedildi", to: `/admin/bulten/kampanya/${id}` };
  }
  const c = await db.newsletterCampaign.create({ data: { ...data, createdBy: staff.id } });
  await audit({ staffId: staff.id, action: "newsletter.campaign.create", entity: "NewsletterCampaign", entityId: c.id });
  return { message: "Taslak oluşturuldu. Sağda önizlemeyi görebilirsiniz.", to: `/admin/bulten/kampanya/${c.id}` };
});

export const testCampaign = adminAction("marketing", async (fd, { staff }) => {
  const id = str(fd, "id");
  const to = str(fd, "to").toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new UserError("Test için geçerli bir e-posta girin");
  if (!(await rateLimit(`nl-test:${staff.id}`, 10, 3600)).ok) throw new UserError("Saatte en fazla 10 test gönderebilirsiniz");
  const c = await db.newsletterCampaign.findUniqueOrThrow({ where: { id } });
  const r = await sendTest(c, to);
  if (r.status === "FAILED") throw new UserError(`Test gönderilemedi: ${r.error ?? ""}`.slice(0, 300));
  return { message: r.status === "SENT" ? `Test e-postası ${to} adresine gönderildi` : "E-posta ayarı olmadığı için test yalnızca kayda alındı", to: `/admin/bulten/kampanya/${id}` };
});

export const sendCampaign = adminAction("marketing", async (fd, { staff }) => {
  const id = str(fd, "id");
  if (!bool(fd, "onay")) throw new UserError("Göndermeden önce onay kutusunu işaretleyin");
  const c = await editable(id);
  const n = await audienceCount(c.audience);
  if (!n) throw new UserError("Bu hedef kitlede onaylı abone yok");
  const when = optStr(fd, "scheduledAt");
  if (when) {
    const at = new Date(`${when}:00+03:00`);
    if (!(at.getTime() > Date.now() + 60_000)) throw new UserError("Zamanlama en az 1 dakika sonrası olmalı");
    await db.newsletterCampaign.update({ where: { id }, data: { status: "SCHEDULED", scheduledAt: at } });
    await enqueue("newsletter.start", { campaignId: id, at: at.getTime() }, { runAt: at, dedupeKey: `nls:${id}:${at.getTime()}` });
    await audit({ staffId: staff.id, action: "newsletter.campaign.schedule", entity: "NewsletterCampaign", entityId: id, after: { at: at.toISOString(), audience: c.audience, estimate: n } });
    return { message: `Kampanya ${at.toLocaleString("tr-TR", { timeZone: "Europe/Istanbul", dateStyle: "long", timeStyle: "short" })} için zamanlandı (yaklaşık ${n} alıcı)`, to: `/admin/bulten/kampanya/${id}` };
  }
  const r = await startCampaign(id);
  await audit({ staffId: staff.id, action: "newsletter.campaign.send", entity: "NewsletterCampaign", entityId: id, after: { audience: c.audience, recipients: r.recipients } });
  return { message: `Gönderim başladı: ${r.recipients} alıcı. İlerlemeyi bu sayfada görebilirsiniz.`, to: `/admin/bulten/kampanya/${id}` };
});

export const cancelSchedule = adminAction("marketing", async (fd, { staff }) => {
  const id = str(fd, "id");
  const c = await db.newsletterCampaign.findUniqueOrThrow({ where: { id } });
  if (c.status !== "SCHEDULED") throw new UserError("Yalnızca zamanlanmış kampanya geri alınabilir");
  await db.newsletterCampaign.update({ where: { id }, data: { status: "DRAFT", scheduledAt: null } });
  await audit({ staffId: staff.id, action: "newsletter.campaign.unschedule", entity: "NewsletterCampaign", entityId: id });
  return { message: "Zamanlama iptal edildi, kampanya taslağa döndü", to: `/admin/bulten/kampanya/${id}` };
});

export const duplicateCampaign = adminAction("marketing", async (fd, { staff }) => {
  const c = await db.newsletterCampaign.findUniqueOrThrow({ where: { id: str(fd, "id") } });
  const n = await db.newsletterCampaign.create({ data: { name: `${c.name} (kopya)`, subject: c.subject, preheader: c.preheader, eyebrow: c.eyebrow, heading: c.heading, body: c.body, heroUrl: c.heroUrl, productIds: c.productIds, ctaLabel: c.ctaLabel, ctaUrl: c.ctaUrl, audience: c.audience, createdBy: staff.id } });
  return { message: "Kampanya kopyalandı", to: `/admin/bulten/kampanya/${n.id}` };
});

export const deleteCampaign = adminAction("marketing", async (fd, { staff }) => {
  const id = str(fd, "id");
  await editable(id);
  await db.newsletterCampaign.delete({ where: { id } });
  await audit({ staffId: staff.id, action: "newsletter.campaign.delete", entity: "NewsletterCampaign", entityId: id });
  return { message: "Taslak silindi", to: "/admin/bulten" };
});
