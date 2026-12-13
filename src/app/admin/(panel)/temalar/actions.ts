"use server";
import { adminAction, bool, optStr, str } from "@/lib/admin-action";
import { audit } from "@/lib/audit";
import { getSetting, setSetting } from "@/lib/settings";
import { UserError } from "@/lib/errors";
import { HEX, THEME_PRESETS, type SeasonalTheme, type ThemeDensity, type ThemeMotif } from "@/lib/theme-presets";
import { slugify } from "@/lib/slug";
import { fromTrInput } from "@/lib/tr-time";

const MOTIFS: ThemeMotif[] = ["kar", "kalp", "yaprak"];
const DENSITIES: ThemeDensity[] = ["sade", "normal", "bol"];
const iso = (v: string | null) => { const r = fromTrInput(v); if (r === "invalid") throw new UserError("Tarih geçersiz"); return r; };
const color = (fd: FormData, k: string, label: string) => { const v = str(fd, k); if (!HEX.test(v)) throw new UserError(`${label} rengi geçersiz`); return v.toLowerCase(); };
const text = (fd: FormData, k: string, max: number) => str(fd, k).slice(0, max);

export const saveTheme = adminAction("content", async (fd, { staff }) => {
  const key = str(fd, "key");
  const { list } = await getSetting("themes");
  const i = list.findIndex((t) => t.key === key);
  const cur = list[i];
  if (!cur) throw new UserError("Tema bulunamadı");
  const motif = str(fd, "motif") as ThemeMotif, density = str(fd, "density") as ThemeDensity;
  if (!MOTIFS.includes(motif)) throw new UserError("Süs türü geçersiz");
  if (!DENSITIES.includes(density)) throw new UserError("Yoğunluk geçersiz");
  const t: SeasonalTheme = {
    ...cur, name: text(fd, "name", 60) || cur.name, motif, density, active: bool(fd, "active"),
    startsAt: iso(optStr(fd, "startsAt")), endsAt: iso(optStr(fd, "endsAt")),
    particles: bool(fd, "particles"), garland: bool(fd, "garland"), hanging: bool(fd, "hanging"),
    dark: color(fd, "dark", "Koyu"), accent: color(fd, "accent", "Vurgu"), paper: color(fd, "paper", "Zemin"),
    announce: text(fd, "announce", 160), eyebrow: text(fd, "eyebrow", 60), tag: text(fd, "tag", 40), ticker: text(fd, "ticker", 60), badge: text(fd, "badge", 30),
  };
  if (t.startsAt && t.endsAt && t.endsAt <= t.startsAt) throw new UserError("Bitiş tarihi başlangıçtan sonra olmalı");
  const next = [...list]; next[i] = t;
  await setSetting("themes", { list: next });
  await audit({ staffId: staff.id, action: "theme.update", entity: "Setting", entityId: `themes:${key}`, before: cur, after: t });
  return `${t.name} teması kaydedildi${t.active ? " ve yayına alındı" : ""}`;
});

export const toggleTheme = adminAction("content", async (fd, { staff }) => {
  const key = str(fd, "key"), on = str(fd, "on") === "1";
  const { list } = await getSetting("themes");
  const t = list.find((x) => x.key === key); if (!t) throw new UserError("Tema bulunamadı");
  await setSetting("themes", { list: list.map((x) => (x.key === key ? { ...x, active: on } : x)) });
  await audit({ staffId: staff.id, action: on ? "theme.on" : "theme.off", entity: "Setting", entityId: `themes:${key}` });
  return on ? `${t.name} açıldı` : `${t.name} kapatıldı`;
});

export const addTheme = adminAction("content", async (fd, { staff }) => {
  const name = text(fd, "name", 60);
  if (!name) throw new UserError("Tema adı zorunlu");
  const motif = str(fd, "motif") as ThemeMotif;
  if (!MOTIFS.includes(motif)) throw new UserError("Süs türü geçersiz");
  const { list } = await getSetting("themes");
  let key = slugify(name) || "tema"; let n = 2;
  while (list.some((t) => t.key === key)) key = `${slugify(name) || "tema"}-${n++}`;
  const from = THEME_PRESETS.find((p) => p.motif === motif)!;
  const t: SeasonalTheme = { ...from, key, name, active: false, startsAt: null, endsAt: null, announce: `${name.toLocaleUpperCase("tr-TR")}  ·  `, eyebrow: `LAVIONNE / ${name.toLocaleUpperCase("tr-TR")}`, badge: name };
  await setSetting("themes", { list: [...list, t] });
  await audit({ staffId: staff.id, action: "theme.create", entity: "Setting", entityId: `themes:${key}`, after: t });
  return { message: `${name} teması oluşturuldu; metinleri ve renkleri düzenleyin`, to: `/admin/temalar#tema-${key}` };
});

export const removeTheme = adminAction("content", async (fd, { staff }) => {
  const key = str(fd, "key");
  const { list } = await getSetting("themes");
  const t = list.find((x) => x.key === key); if (!t) throw new UserError("Tema bulunamadı");
  const preset = THEME_PRESETS.find((p) => p.key === key);
  const next = preset ? list.map((x) => (x.key === key ? { ...preset } : x)) : list.filter((x) => x.key !== key);
  await setSetting("themes", { list: next });
  await audit({ staffId: staff.id, action: preset ? "theme.reset" : "theme.delete", entity: "Setting", entityId: `themes:${key}`, before: t });
  return preset ? `${t.name} varsayılan ayarlarına döndü` : `${t.name} silindi`;
});
