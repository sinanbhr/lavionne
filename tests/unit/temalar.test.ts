import { describe, expect, it } from "vitest";
import { THEME_PRESETS, pickActiveTheme, type SeasonalTheme } from "@/lib/theme-presets";

const t = (o: Partial<SeasonalTheme>): SeasonalTheme => ({ ...THEME_PRESETS[0]!, ...o });
const now = new Date("2026-12-20T12:00:00Z");

describe("özel gün teması seçimi", () => {
  it("kapalı temalar gösterilmez", () => { expect(pickActiveTheme([t({ active: false })], now)).toBeNull(); });
  it("açık ve tarihsiz tema gösterilir", () => { expect(pickActiveTheme([t({ active: true })], now)?.key).toBe("yilbasi"); });
  it("başlangıcı gelmemiş tema gösterilmez, bitişi geçmiş tema gösterilmez", () => {
    expect(pickActiveTheme([t({ active: true, startsAt: "2027-01-01T00:00:00Z" })], now)).toBeNull();
    expect(pickActiveTheme([t({ active: true, endsAt: "2026-12-01T00:00:00Z" })], now)).toBeNull();
    expect(pickActiveTheme([t({ active: true, startsAt: "2026-12-01T00:00:00Z", endsAt: "2027-01-01T00:00:00Z" })], now)?.key).toBe("yilbasi");
  });
  it("çakışmada listede önce gelen kazanır", () => {
    expect(pickActiveTheme([t({ key: "a", active: true }), t({ key: "b", active: true })], now)?.key).toBe("a");
  });
  it("önizleme kapalı temayı da gösterir", () => {
    expect(pickActiveTheme([t({ key: "a", active: false })], now, "a")?.key).toBe("a");
    expect(pickActiveTheme([t({ key: "a", active: false })], now, "yok")).toBeNull();
  });
});
