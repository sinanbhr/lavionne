import type { StaffRole } from "@prisma/client";

/** Yönetim modülleri — V9'daki 19 modülün tamamı. */
export const ADMIN_MODULES = [
  { key: "genel-bakis", label: "Genel bakış", group: "STÜDYO", perm: "dashboard" },
  { key: "siparisler", label: "Siparişler", group: "OPERASYON", perm: "orders" },
  { key: "urunler", label: "Ürünler ve stok", group: "OPERASYON", perm: "catalog" },
  { key: "kategoriler", label: "Kategoriler", group: "OPERASYON", perm: "catalog" },
  { key: "vitrin", label: "Vitrin ve kampanyalar", group: "OPERASYON", perm: "catalog" },
  { key: "yorumlar", label: "Yorumlar ve puanlar", group: "OPERASYON", perm: "reviews" },
  { key: "kargo", label: "Kargo ve iade", group: "OPERASYON", perm: "orders" },
  { key: "musteriler", label: "Müşteriler", group: "MÜŞTERİ & PAZARLAMA", perm: "customers" },
  { key: "kuponlar", label: "Kuponlar", group: "MÜŞTERİ & PAZARLAMA", perm: "marketing" },
  { key: "sadakat", label: "Müşteri sadakati", group: "MÜŞTERİ & PAZARLAMA", perm: "marketing" },
  { key: "reklam", label: "Reklam ve kârlılık", group: "MÜŞTERİ & PAZARLAMA", perm: "marketing" },
  { key: "personel", label: "Personel avantajları", group: "MÜŞTERİ & PAZARLAMA", perm: "staff-benefits" },
  { key: "blog", label: "Blog / Journal", group: "İÇERİK", perm: "content" },
  { key: "bulten", label: "Haber bülteni", group: "İÇERİK", perm: "marketing" },
  { key: "seo", label: "SEO yönetimi", group: "İÇERİK", perm: "seo" },
  { key: "finans", label: "Finans ve fatura", group: "İŞLETME", perm: "finance" },
  { key: "yetkiler", label: "Yetkiler ve ayarlar", group: "İŞLETME", perm: "settings" },
  { key: "iletisim", label: "E-posta ve SMS", group: "İLETİŞİM", perm: "communication" },
  { key: "popup", label: "Pop-up ve çerezler", group: "DENEYİM", perm: "content" },
  { key: "temalar", label: "Özel gün temaları", group: "DENEYİM", perm: "content" },
  { key: "marka", label: "Logo ve marka kimliği", group: "DENEYİM", perm: "brand" },
] as const;

export type Permission = (typeof ADMIN_MODULES)[number]["perm"];

const ALL: Permission[] = [...new Set(ADMIN_MODULES.map((m) => m.perm))];

export const ROLE_PERMISSIONS: Record<StaffRole, Permission[]> = {
  OWNER: ALL,
  ADMIN: ALL,
  OPERATIONS: ["dashboard", "orders", "catalog", "reviews", "customers"],
  CONTENT: ["dashboard", "content", "seo", "brand", "catalog"],
  FINANCE: ["dashboard", "finance", "orders"],
  SUPPORT: ["dashboard", "orders", "customers", "reviews"],
};

export const ROLE_LABELS: Record<StaffRole, string> = {
  OWNER: "İşletme sahibi", ADMIN: "Yönetici", OPERATIONS: "Operasyon", CONTENT: "İçerik", FINANCE: "Finans", SUPPORT: "Müşteri destek",
};

export function can(role: StaffRole, extra: string[], perm: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(perm) || extra.includes(perm);
}
