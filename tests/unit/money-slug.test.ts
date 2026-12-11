import { describe, expect, it } from "vitest";
import { formatTRY, parseTRY, taxFromGross } from "@/lib/money";
import { slugify, uniqueSlug } from "@/lib/slug";

describe("para", () => {
  it("V9 biçiminde TL gösterir", () => {
    expect(formatTRY(119000)).toBe("1.190 ₺");
    expect(formatTRY(69050)).toBe("690,5 ₺");
  });
  it("Türkçe ve noktalı tutarları kuruşa çevirir", () => {
    expect(parseTRY("1.190,50")).toBe(119050);
    expect(parseTRY("1190.5")).toBe(119050);
    expect(parseTRY("690 ₺")).toBe(69000);
    expect(() => parseTRY("-1")).toThrow();
  });
  it("KDV dahil fiyattan KDV payını hesaplar", () => {
    expect(taxFromGross(12000, 2000)).toBe(2000);
    expect(taxFromGross(11000, 1000)).toBe(1000);
  });
});

describe("Türkçe URL", () => {
  it("Türkçe karakterleri ASCII'ye çevirir", () => {
    expect(slugify("Işık & Mum Seçkisi")).toBe("isik-ve-mum-seckisi");
    expect(slugify("  Çiçekli Güğüm Öğüt Şık  ")).toBe("cicekli-gugum-ogut-sik");
    expect(slugify("İSTANBUL ÜRÜNLERİ")).toBe("istanbul-urunleri");
    expect(slugify("--a--b--")).toBe("a-b");
  });
  it("çakışmada numara ekler", async () => {
    const taken = new Set(["mum", "mum-2"]);
    expect(await uniqueSlug("Mum", async (s) => taken.has(s))).toBe("mum-3");
  });
});
