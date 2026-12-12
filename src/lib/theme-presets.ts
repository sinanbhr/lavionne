/** Özel gün temaları: hazır şablonlar ve tipler (sunucu ve istemci ortak). */
export type ThemeMotif = "kar" | "kalp" | "yaprak";
export type ThemeDensity = "sade" | "normal" | "bol";
export type SeasonalTheme = {
  key: string; name: string; motif: ThemeMotif; active: boolean;
  startsAt: string | null; endsAt: string | null; density: ThemeDensity;
  particles: boolean; garland: boolean; hanging: boolean;
  dark: string; accent: string; paper: string;
  announce: string; eyebrow: string; tag: string; ticker: string; badge: string;
};

export const MOTIF_LABEL: Record<ThemeMotif, string> = { kar: "Kar + çam girlandı + yılbaşı topları", kalp: "Uçuşan kalpler + kalp girlandı", yaprak: "Düşen çiçek yaprakları + çiçekli sarmaşık" };

const base = { active: false, startsAt: null, endsAt: null, density: "normal" as ThemeDensity, particles: true, garland: true, hanging: true };

export const THEME_PRESETS: SeasonalTheme[] = [
  { ...base, key: "yilbasi", name: "Yılbaşı", motif: "kar", dark: "#1e2b25", accent: "#a8834a", paper: "#f4f1ea",
    announce: "YENİ YIL SEÇKİSİ  ·  Tüm siparişlerde ücretsiz yılbaşı hediye paketi  ·  31 Aralık'a kadar", eyebrow: "LAVIONNE / YENİ YIL", tag: "THE WINTER EDIT", ticker: "✦  Ücretsiz yılbaşı hediye paketi", badge: "Yılbaşı seçkisi" },
  { ...base, key: "sevgililer", name: "Sevgililer Günü", motif: "kalp", dark: "#3b2026", accent: "#9b3d4a", paper: "#f7f0ed",
    announce: "SEVGİLİLER GÜNÜ  ·  Siparişinize el yazısı not kartı  ·  14 Şubat'a özel", eyebrow: "LAVIONNE / SEVGİYLE", tag: "THE LOVE EDIT", ticker: "♡  El yazısı not kartı hediye", badge: "Sevgiliye" },
  { ...base, key: "anneler", name: "Anneler Günü", motif: "yaprak", dark: "#3f3a30", accent: "#9a7b5c", paper: "#f6f2ea",
    announce: "ANNELER GÜNÜ  ·  Kurutulmuş çiçekli özel paketleme", eyebrow: "LAVIONNE / ANNEME", tag: "THE MOTHER'S EDIT", ticker: "❀  Çiçekli özel paketleme", badge: "Anneye hediye" },
];

export const HEX = /^#[0-9a-f]{6}$/i;

/** Şu an yayında olan tema (açık + tarih aralığında). İlk eşleşen kazanır. */
export function pickActiveTheme(list: SeasonalTheme[], now = new Date(), previewKey?: string | null): SeasonalTheme | null {
  if (previewKey) { const p = list.find((t) => t.key === previewKey); if (p) return p; }
  const t = now.getTime();
  return list.find((x) => x.active && (!x.startsAt || new Date(x.startsAt).getTime() <= t) && (!x.endsAt || new Date(x.endsAt).getTime() > t)) ?? null;
}
