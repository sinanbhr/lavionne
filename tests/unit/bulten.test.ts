import { describe, expect, it } from "vitest";
import { safeTarget } from "@/lib/services/newsletter";
import { siteUrl } from "@/lib/env";

describe("bülten tıklama yönlendirmesi", () => {
  it("yalnızca kendi sitemize yönlendirir", () => {
    const site = siteUrl();
    expect(safeTarget(`${site}/urunler?a=1`)).toBe(`${site}/urunler?a=1`);
    expect(safeTarget("/urun/x")).toBe(`${site}/urun/x`);
    expect(safeTarget("https://kotu.example/x")).toBe(site);
    expect(safeTarget("//kotu.example/x")).toBe(site);
    expect(safeTarget(null)).toBe(site);
  });
});
