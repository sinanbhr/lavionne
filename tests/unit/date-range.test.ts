import { describe, expect, it } from "vitest";
import { resolveRange } from "@/lib/services/date-range";

const now = new Date("2026-12-12T22:30:00Z"); // İstanbul: 13 Aralık 01:30
describe("rapor tarih aralığı (İstanbul)", () => {
  it("bugün İstanbul gününe göre hesaplanır", () => {
    const r = resolveRange({ donem: "bugun" }, now);
    expect([r.bas, r.bit]).toEqual(["2026-12-13", "2026-12-13"]);
    expect(r.from.toISOString()).toBe("2026-12-12T21:00:00.000Z");
    expect(r.to.toISOString()).toBe("2026-12-13T21:00:00.000Z");
  });
  it("dün, bu ay, geçen ay, son 7 gün", () => {
    expect(resolveRange({ donem: "dun" }, now).bas).toBe("2026-12-12");
    expect(resolveRange({ donem: "bu-ay" }, now).bas).toBe("2026-12-01");
    const g = resolveRange({ donem: "gecen-ay" }, now); expect([g.bas, g.bit]).toEqual(["2026-11-01", "2026-11-30"]);
    expect(resolveRange({ donem: "7" }, now).bas).toBe("2026-12-07");
    expect(resolveRange({}, now).key).toBe("30");
  });
  it("özel aralık: ters sıra düzeltilir, gelecek bugüne çekilir, geçersiz tarih yok sayılır", () => {
    const r = resolveRange({ bas: "2026-12-20", bit: "2026-12-01" }, now);
    expect([r.bas, r.bit, r.key]).toEqual(["2026-12-01", "2026-12-13", "ozel"]);
    expect(resolveRange({ bas: "x", bit: "2026-12-01" }, now).key).toBe("30");
  });
});
