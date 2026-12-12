"use server";
import { db } from "@/lib/db";
import { adminAction, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { addRedirect, normalizePath } from "@/lib/services/redirects";
import { getSetting, setSetting } from "@/lib/settings";
import { saveSecrets } from "@/lib/secrets";
import { checkProperty } from "@/lib/integrations/search-console";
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
  // Search Console: meta content isteğe bağlıdır (alan adı mülkü DNS/CNAME ile doğrulanabilir)
  const gsc = str(fd, "gscVerification").replace(/.*content="([^"]+)".*/, "$1");
  if (gsc && !/^[A-Za-z0-9_-]{20,}$/.test(gsc)) throw new UserError("Search Console meta kodu geçersiz (meta etiketin content değeri). DNS/CNAME ile doğruladıysanız boş bırakın.");
  const gscMethod = (["dns", "meta"].includes(str(fd, "gscMethod")) ? str(fd, "gscMethod") : (gsc ? "meta" : "")) as "" | "dns" | "meta";
  if (gscMethod === "meta" && !gsc) throw new UserError("HTML meta yöntemi için content değerini girin ya da DNS/CNAME yöntemini seçin");
  const gscProperty = str(fd, "gscProperty") || "sc-domain:lavionne.com";
  if (!/^(sc-domain:[a-z0-9.-]+\.[a-z]{2,}|https?:\/\/[^\s]+\/)$/i.test(gscProperty)) throw new UserError("Mülk biçimi sc-domain:lavionne.com veya https://www.lavionne.com/ olmalı");
  const titleTemplate = str(fd, "titleTemplate");
  if (!titleTemplate.includes("%s")) throw new UserError("Başlık şablonu %s içermeli");
  const data = { titleTemplate, defaultTitle: str(fd, "defaultTitle"), defaultDesc: str(fd, "defaultDesc"), gscVerification: gsc, gscMethod, gscProperty, ga4Id, gtmId, merchantId, metaPixelId, adsId, adsLabel, adsOfflineName };
  await setSetting("seo", data);
  await audit({ staffId: staff.id, action: "seo.settings", entity: "Setting", entityId: "seo", after: data });
  return "SEO ve Google ayarları kaydedildi";
});


export const declareGscVerified = adminAction("seo", async (fd, { staff }) => {
  const seo = await getSetting("seo");
  const method = str(fd, "method") === "meta" ? "meta" : "dns";
  if (str(fd, "op") === "geri") {
    await setSetting("seo", { gscManual: null });
    await audit({ staffId: staff.id, action: "seo.gsc_manual_clear", entity: "Setting", entityId: "seo" });
    return "Elle bildirim kaldırıldı";
  }
  await setSetting("seo", { gscManual: { at: new Date().toISOString(), by: staff.name, method }, gscMethod: seo.gscMethod || method });
  await audit({ staffId: staff.id, action: "seo.gsc_manual_verify", entity: "Setting", entityId: "seo", after: { method, property: seo.gscProperty } });
  return "Doğrulama elle bildirildi. Kesin teyit için Google hesabını bağlayın.";
});

export const recheckGsc = adminAction("seo", async (_fd, { staff }) => {
  const seo = await getSetting("seo");
  const check = await checkProperty(seo.gscProperty || "sc-domain:lavionne.com");
  await setSetting("seo", { gscApi: check });
  await audit({ staffId: staff.id, action: "seo.gsc_check", entity: "Setting", entityId: "seo", after: { found: check.found, permission: check.permission, ok: check.ok } });
  if (!check.ok) throw new UserError(`Search Console kontrolü başarısız: ${check.error}`);
  return check.owner ? "API: mülk doğrulanmış, hesap sahibi" : check.found ? "API: mülke erişim var ama sahip değil" : "API: mülk bu Google hesabında bulunamadı";
});

export const disconnectGsc = adminAction("seo", async (_fd, { staff }) => {
  if (staff.role !== "OWNER") throw new UserError("Google bağlantısını yalnızca işletme sahibi kaldırabilir");
  await saveSecrets({ GSC_REFRESH_TOKEN: "" }, staff.id);
  await setSetting("seo", { gscApi: null });
  await audit({ staffId: staff.id, action: "seo.gsc_disconnect", entity: "Setting", entityId: "seo" });
  return "Google Search Console bağlantısı kaldırıldı";
});
