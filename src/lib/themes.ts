import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { getSetting } from "./settings";
import { getStaffSession } from "./session";
import { pickActiveTheme, type SeasonalTheme } from "./theme-presets";

export const PREVIEW_COOKIE = "lv_tema_onizleme";

/** Mağazada gösterilecek tema. Önizleme çerezi yalnızca giriş yapmış yöneticide geçerlidir. */
export const themeState = cache(async (): Promise<{ theme: SeasonalTheme | null; preview: boolean }> => {
  const { list } = await getSetting("themes");
  const jar = await cookies();
  const preview = jar.get(PREVIEW_COOKIE)?.value;
  let previewKey: string | null = null;
  if (preview) {
    const s = await getStaffSession().catch(() => null);
    if (s) previewKey = preview;
  }
  const theme = pickActiveTheme(list, new Date(), previewKey);
  return { theme, preview: !!previewKey && theme?.key === previewKey };
});

export const currentTheme = async () => (await themeState()).theme;

/** Tema renkleri ve rozet metni için güvenli CSS. */
export function themeCss(t: SeasonalTheme): string {
  const hex = (v: string, d: string) => (/^#[0-9a-f]{6}$/i.test(v) ? v : d);
  const dark = hex(t.dark, "#262822"), accent = hex(t.accent, "#8a624c"), paper = hex(t.paper, "#faf9f6");
  const badge = JSON.stringify(t.badge.slice(0, 40)).replace(/</g, "\\3c ");
  return `:root{--dark:${dark};--accent:${accent};--paper:${paper};--lv-badge:${badge}}
body{background:${paper}}
.announce{background:${dark}!important}
.hero h1 em{color:${accent}!important}
.photo-tag{box-shadow:inset 0 2px 0 ${accent}}
.ticker span:first-child{color:${accent};font-weight:600}
.nav{background:color-mix(in srgb,${paper} 97%,transparent)!important}
.bottomnav .count,.navbag .count{background:${dark}}`;
}
