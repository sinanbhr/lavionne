/** Mağaza sayfası kampanya alanları (A üst vitrin, B ürünler arası kart, C alt ikili kutu). */
export type PromoKey = "hero" | "card" | "duo1" | "duo2";
export type Promo = {
  active: boolean; startsAt: string | null; endsAt: string | null;
  tag: string; title: string; titleEm: string; text: string; button: string; href: string;
  image: string; imageMobile: string;
  /** "urunler" = Tüm ürünler sayfası, "*" = tüm kategori sayfaları, diğerleri = kategori slug'ı */
  where: string[];
  countdown?: boolean; position?: number;
};
export type ShopPromos = Record<PromoKey, Promo>;
export const PROMO_KEYS: PromoKey[] = ["hero", "card", "duo1", "duo2"];
export const PROMO_LABEL: Record<PromoKey, string> = { hero: "A · Üst vitrin", card: "B · Ürünler arası kart", duo1: "C · Alt kutu (sol)", duo2: "C · Alt kutu (sağ)" };

const base = (o: Partial<Promo>): Promo => ({ active: false, startsAt: null, endsAt: null, tag: "", title: "", titleEm: "", text: "", button: "", href: "/urunler", image: "", imageMobile: "", where: ["urunler", "*"], ...o });
export const PROMO_DEFAULTS: ShopPromos = {
  hero: base({ tag: "YILBAŞI KAMPANYASI", title: "Işığı hediye et,", titleEm: "%15 daha az öde.", text: "Seçili mum setlerinde yılbaşına özel indirim. Her sipariş el yapımı hediye kutusunda gönderilir.", button: "Kampanyayı gör", image: "/media/demo/urun-1.webp", countdown: true }),
  card: base({ tag: "KAMPANYA", title: "Hediye seti", titleEm: "%15 indirimli.", text: "Yılbaşına özel üçlü setlerde.", button: "Setleri gör", image: "/media/demo/urun-3.webp", position: 4 }),
  duo1: base({ tag: "HEDİYE", title: "Ücretsiz hediye paketi", text: "Tüm siparişlerde el yapımı kutu ve kişisel not kartı.", button: "Detaylar", href: "/sayfa/teslimat-ve-iade", image: "/media/demo/urun-2.webp" }),
  duo2: base({ tag: "LAVIONNE CIRCLE", title: "Her alışverişte puan kazan", text: "Üye olun, her siparişte puan kazanın.", button: "Üye ol", href: "/hesabim/kayit", image: "/media/demo/urun-3.webp" }),
};

/** Bağlantı yalnızca site içi yol ya da https adresi olabilir (açık yönlendirme yok). */
export function safeHref(v: string): string | null {
  const s = v.trim();
  if (/^\/(?!\/)[^\s]*$/.test(s)) return s;
  if (/^https:\/\/[^\s]+$/.test(s)) return s;
  return null;
}

export function promoLive(p: Promo, page: { kind: "urunler" } | { kind: "kategori"; slug: string }, now: Date): boolean {
  if (!p.active || !p.title.trim() || !p.image) return false;
  if (p.startsAt && new Date(p.startsAt) > now) return false;
  if (p.endsAt && new Date(p.endsAt) <= now) return false;
  return page.kind === "urunler" ? p.where.includes("urunler") : p.where.includes("*") || p.where.includes(page.slug);
}

export function daysLeft(p: Promo, now: Date): number | null {
  if (!p.endsAt) return null;
  return Math.max(0, Math.ceil((new Date(p.endsAt).getTime() - now.getTime()) / 864e5));
}
