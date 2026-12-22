import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { THEME_PRESETS, type SeasonalTheme } from "./theme-presets";
import { STORY_DEFAULTS } from "./story";
import { PROMO_DEFAULTS, type ShopPromos } from "./promos";

/** Panelden yönetilen ayarlar ve varsayılanları. */
export const DEFAULTS = {
  brand: {
    name: "LA VIONNE",
    tagline: "Her detay bir sanat.",
    taglineEn: "Art in Every Detail.",
    logoDesktop: "/media/brand/logo.png",
    logoMobile: "/media/brand/logo.png",
    logoFooter: "/media/brand/logo.png",
    logoAdmin: "/media/brand/logo-admin.png",
    favicon: "/media/brand/favicon.png",
    logoAlt: "LAVIONNE",
  },
  shipping: { flatKurus: 7900, freeOverKurus: 150000, carrier: "manual", estimate: "1–3 iş günü içinde kargoda" },
  tax: { defaultRateBps: 2000, approvedByAccountant: false },
  checkout: { reservationMinutes: 15 },
  // PayTR seçildi (2026-12-11). Anahtarlar tanımlı değilse geliştirme/staging test sağlayıcıya düşer; production reddeder.
  payment: { provider: "paytr" as "mock" | "iyzico" | "paytr" },
  invoice: { provider: "mock", issueOn: "PAID" as "PAID" | "SHIPPED" },
  welcome: {
    active: true, eyebrow: "LAVIONNE / HOŞ GELDİNİZ", title: "Her detay bir sanat.",
    text: "Yeni koleksiyonları ve Lavionne Dünyası ayrıcalıklarını ilk siz keşfedin.", cta: "Koleksiyonu keşfet", href: "/urunler",
    image: "/media/demo/urun-3.webp", delaySec: 2, frequencyDays: 7, startsAt: null as string | null, endsAt: null as string | null,
  },
  cookie: { version: "2026-12-v1", reconsentDays: 365 },
  seo: {
    titleTemplate: "%s | LAVIONNE",
    defaultTitle: "Dekoratif Mumlar ve Tasarım Objeleri | LAVIONNE",
    defaultDesc: "Lavionne ile dekoratif mumlar, vazolar ve heykelsi objeleri keşfedin. Işık, form ve dokuyla yaşam alanınıza sanat katın. Her detay bir sanat.",
    gscVerification: "", ga4Id: "",
    // Search Console: doğrulama yöntemi (dns = alan adı mülkü DNS/CNAME, meta = HTML etiketi), mülk, elle bildirim ve son API kontrolü
    gscMethod: "" as "" | "dns" | "meta", gscProperty: "sc-domain:lavionne.com",
    gscManual: null as null | { at: string; by: string; method: string },
    gscApi: null as null | { at: string; ok: boolean; found: boolean; permission: string | null; owner: boolean; error: string | null; sites: string[] }, gtmId: "", metaPixelId: "", merchantId: "",
    // Google Ads: dönüşüm kimliği (AW-…), satın alma dönüşüm etiketi, çevrimdışı dönüşüm adı (Ads → Dönüşümler → İçe aktar)
    adsId: "", adsLabel: "", adsOfflineName: "",
  },
  story: STORY_DEFAULTS,
  // İade ve değişim kuralları (Mesafeli Sözleşmeler Yönetmeliği: 14 gün cayma; iade kargo ücreti tüketiciye yüklenmez)
  returns: {
    enabled: true, windowDays: 14, exchangeEnabled: true, photoRequiredForDamage: true,
    carrierName: "", returnCode: "", returnAddress: "",
    instructions: "Ürünü kullanılmamış hâliyle, mümkünse orijinal ambalajında, fatura veya sipariş numaranızı içine koyarak gönderin. Yakılmış mumlar ve kullanılmış ürünler iade alınamaz.",
    usedNotice: "Yakılmış mumlar ve kullanılmış ürünler hijyen ve ürün niteliği gereği iade alınamaz; incelemede kullanıldığı anlaşılan ürünlerin iadesi reddedilebilir veya değer kaybı düşülerek kısmi iade yapılabilir.",
  },
  themes: { list: THEME_PRESETS as SeasonalTheme[] },
  shopPromos: PROMO_DEFAULTS as ShopPromos,
  company: { legalName: "", mersis: "", taxOffice: "", taxNo: "", address: "", phone: "", email: "", kep: "", orderNotifyEmail: "", showAddress: true },
};

export type SettingKey = keyof typeof DEFAULTS;
export type SettingValue<K extends SettingKey> = (typeof DEFAULTS)[K];

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const row = await db.setting.findUnique({ where: { key } });
  return { ...DEFAULTS[key], ...((row?.value as object | null) ?? {}) } as SettingValue<K>;
}

export async function setSetting<K extends SettingKey>(key: K, value: Partial<SettingValue<K>>) {
  const current = await getSetting(key);
  const merged = { ...current, ...value } as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({ where: { key }, create: { key, value: merged }, update: { value: merged } });
  return merged;
}
