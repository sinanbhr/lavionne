import { describe, expect, it } from "vitest";
import { PROMO_DEFAULTS, daysLeft, promoLive, safeHref, type Promo } from "@/lib/promos";
import { fromTrInput, toTrInput } from "@/lib/tr-time";

const p = (o: Partial<Promo>): Promo => ({ ...PROMO_DEFAULTS.hero, active: true, ...o });
const now = new Date("2026-12-20T12:00:00Z");

describe("mağaza kampanya alanları", () => {
  it("bağlantı yalnızca site içi yol veya https olabilir", () => {
    expect(safeHref("/koleksiyonlar/mum")).toBe("/koleksiyonlar/mum");
    expect(safeHref("https://ornek.com/x")).toBe("https://ornek.com/x");
    for (const bad of ["//kotu.com", "javascript:alert(1)", "http://x.com", "kotu.com", "/a b"]) expect(safeHref(bad)).toBeNull();
  });
  it("kapalı, görselsiz, tarih dışı alan gösterilmez", () => {
    expect(promoLive(p({ active: false }), { kind: "urunler" }, now)).toBe(false);
    expect(promoLive(p({ image: "" }), { kind: "urunler" }, now)).toBe(false);
    expect(promoLive(p({ startsAt: "2026-12-21T00:00:00Z" }), { kind: "urunler" }, now)).toBe(false);
    expect(promoLive(p({ endsAt: "2026-12-20T11:00:00Z" }), { kind: "urunler" }, now)).toBe(false);
    expect(promoLive(p({}), { kind: "urunler" }, now)).toBe(true);
  });
  it("sayfa seçimi: tüm ürünler, tüm kategoriler, tek kategori", () => {
    expect(promoLive(p({ where: ["*"] }), { kind: "urunler" }, now)).toBe(false);
    expect(promoLive(p({ where: ["*"] }), { kind: "kategori", slug: "mum" }, now)).toBe(true);
    expect(promoLive(p({ where: ["mum"] }), { kind: "kategori", slug: "mum" }, now)).toBe(true);
    expect(promoLive(p({ where: ["mum"] }), { kind: "kategori", slug: "obje" }, now)).toBe(false);
  });
  it("geri sayım gün olarak yuvarlanır", () => {
    expect(daysLeft(p({ endsAt: "2026-12-31T21:00:00Z" }), now)).toBe(12);
    expect(daysLeft(p({ endsAt: null }), now)).toBeNull();
  });
  it("panel tarihleri İstanbul saatiyle yorumlanır", () => {
    expect(fromTrInput("2026-12-31T23:59")).toBe("2026-12-31T20:59:00.000Z");
    expect(toTrInput("2026-12-31T20:59:00.000Z")).toBe("2026-12-31T23:59");
    expect(fromTrInput("saçma")).toBe("invalid");
    expect(fromTrInput(null)).toBeNull();
  });
});
