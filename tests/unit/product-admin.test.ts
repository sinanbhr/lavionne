import { describe, expect, it } from "vitest";
import { marginOf, parseStockLines, productTabOf } from "@/lib/services/product-admin";

describe("ürün yönetimi yardımcıları", () => {
  it("toplu stok satırlarını ayrıştırır (boşluk, sekme, ; ve , ayraçları)", () => {
    const r = parseStockLines("lv-001 12\nLV-002\t-1\nLV-003;5\nLV-004,+3\n\nbozuk satır burada");
    expect(r.rows).toEqual([{ sku: "LV-001", qty: 12 }, { sku: "LV-002", qty: -1 }, { sku: "LV-003", qty: 5 }, { sku: "LV-004", qty: 3 }]);
    expect(r.errors).toHaveLength(1);
  });
  it("kâr marjı KDV hariç fiyata göre hesaplanır", () => {
    expect(marginOf(120000, 40000, 2000)).toBeCloseTo(0.6, 5); // 1.200 ₺ KDV dahil → 1.000 ₺; maliyet 400 ₺
    expect(marginOf(120000, null, 2000)).toBeNull();
  });
  it("bilinmeyen sekme Tümü'ne düşer", () => expect(productTabOf("x").key).toBe("tumu"));
});
