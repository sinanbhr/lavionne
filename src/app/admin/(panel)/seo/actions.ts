"use server";
import { db } from "@/lib/db";
import { adminAction, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { addRedirect, normalizePath } from "@/lib/services/redirects";
import { setSetting } from "@/lib/settings";
import { UserError } from "@/lib/errors";


export const addManualRedirect = adminAction("seo", async (fd, { staff }) => {
  const from = normalizePath(str(fd, "from"));
  const to = str(fd, "to");
  const target = /^https:\/\//i.test(to) ? to : normalizePath(to);
  if (from === "/" || from.startsWith("/admin") || from.startsWith("/api")) throw new UserError("Bu yol yönlendirilemez");
  if (!to || from === target) throw new UserError("Geçerli bir hedef girin");
  await db.$transaction(async (tx) => {
    await addRedirect(from, target, false, tx);
    await audit({ staffId: staff.id, action: "seo.redirect_add", entity: "Redirect", after: { from, to: target } }, tx);
  });
  return "301 yönlendirme eklendi";
});

export const deleteRedirect = adminAction("seo", async (fd, { staff }) => {
  const id = str(fd, "id");
  const r = await db.redirect.delete({ where: { id } });
  await audit({ staffId: staff.id, action: "seo.redirect_delete", entity: "Redirect", entityId: id, before: r });
  return "Yönlendirme silindi";
});

export const addGone = adminAction("seo", async (fd, { staff }) => {
  const path = normalizePath(str(fd, "path"));
  if (path === "/" || path.startsWith("/admin")) throw new UserError("Bu yol 410 yapılamaz");
  await db.goneUrl.upsert({ where: { path }, create: { path }, update: {} });
  await db.redirect.deleteMany({ where: { fromPath: path } });
  await audit({ staffId: staff.id, action: "seo.gone_add", entity: "GoneUrl", after: { path } });
  return "URL kalıcı olarak kaldırıldı (410) olarak işaretlendi";
});

export const deleteGone = adminAction("seo", async (fd, { staff }) => {
  const id = str(fd, "id");
  await db.goneUrl.delete({ where: { id } });
  await audit({ staffId: staff.id, action: "seo.gone_delete", entity: "GoneUrl", entityId: id });
  return "410 kaydı kaldırıldı";
});

export const saveSeoSettings = adminAction("seo", async (fd, { staff }) => {
  const ga4Id = str(fd, "ga4Id"), gtmId = str(fd, "gtmId"), merchantId = str(fd, "merchantId"), metaPixelId = str(fd, "metaPixelId");
  if (ga4Id && !/^G-[A-Z0-9]{4,}$/.test(ga4Id)) throw new UserError("GA4 ölçüm kimliği G-XXXXXXX biçiminde olmalı");
  if (gtmId && !/^GTM-[A-Z0-9]{4,}$/.test(gtmId)) throw new UserError("GTM kimliği GTM-XXXXXX biçiminde olmalı");
  if (merchantId && !/^\d{5,}$/.test(merchantId)) throw new UserError("Merchant Center kimliği yalnızca rakam olmalı");
  if (metaPixelId && !/^\d{6,}$/.test(metaPixelId)) throw new UserError("Meta Pixel kimliği yalnızca rakam olmalı");
  const adsId = str(fd, "adsId").toUpperCase(), adsLabel = str(fd, "adsLabel"), adsOfflineName = str(fd, "adsOfflineName").slice(0, 100);
  if (adsId && !/^AW-\d{6,}$/.test(adsId)) throw new UserError("Google Ads dönüşüm kimliği AW-123456789 biçiminde olmalı");
  if (adsLabel && !/^[A-Za-z0-9_-]{6,40}$/.test(adsLabel)) throw new UserError("Google Ads dönüşüm etiketi geçersiz");
  if (adsLabel && !adsId) throw new UserError("Dönüşüm etiketi için önce Google Ads dönüşüm kimliğini girin");
  const gsc = str(fd, "gscVerification").replace(/.*content="([^"]+)".*/, "$1");
  if (gsc && !/^[A-Za-z0-9_-]{20,}$/.test(gsc)) throw new UserError("Search Console doğrulama kodu geçersiz (meta etiketin content değeri)");
  const titleTemplate = str(fd, "titleTemplate");
  if (!titleTemplate.includes("%s")) throw new UserError("Başlık şablonu %s içermeli");
  const data = { titleTemplate, defaultTitle: str(fd, "defaultTitle"), defaultDesc: str(fd, "defaultDesc"), gscVerification: gsc, ga4Id, gtmId, merchantId, metaPixelId, adsId, adsLabel, adsOfflineName };
  await setSetting("seo", data);
  await audit({ staffId: staff.id, action: "seo.settings", entity: "Setting", entityId: "seo", after: data });
  return "SEO ve Google ayarları kaydedildi";
});

