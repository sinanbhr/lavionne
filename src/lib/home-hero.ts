/** Ana sayfa büyük görselin yazıları (Vitrin ayarlarından değişir). */
export const HERO_DEFAULTS = { eyebrow: "LA VIONNE / KOLEKSİYON 01", tag: "01 / Yumuşak formlar", tagShow: false };

export function heroTexts(blocks: unknown) {
  const b = (blocks && typeof blocks === "object" ? blocks : {}) as Record<string, unknown>;
  const s = (v: unknown, d: string) => (typeof v === "string" && v.trim() ? v.trim() : d);
  return { eyebrow: s(b.heroEyebrow, HERO_DEFAULTS.eyebrow), tag: s(b.heroTag, HERO_DEFAULTS.tag), tagShow: typeof b.heroTagShow === "boolean" ? b.heroTagShow : HERO_DEFAULTS.tagShow };
}
