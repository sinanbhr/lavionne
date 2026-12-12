import { describe, expect, it } from "vitest";
import { queueOrder, queueWhere, tabOf, waiting } from "@/lib/services/order-queue";

describe("sipariş kuyruğu", () => {
  it("varsayılan sekme işlem bekleyen (Yeni + Hazırlanıyor), en eski üstte", () => {
    expect(tabOf(undefined).key).toBe("bekleyen");
    expect(queueWhere({})).toMatchObject({ status: { in: ["PAID", "PREPARING"] } });
    expect(queueOrder({})[0]).toEqual({ paidAt: "asc" });
    expect(queueOrder({ sekme: "tumu" })[0]).toEqual({ placedAt: "desc" });
    expect(queueWhere({ sekme: "tumu" }).status).toBeUndefined();
    expect(tabOf("bilinmeyen").key).toBe("bekleyen");
  });
  it("arama takip no ve telefonda da çalışır; test filtresi", () => {
    const w = queueWhere({ q: "YK123", test: "0" });
    expect(w.isTest).toBe(false);
    expect(JSON.stringify(w.OR)).toContain("trackingNo");
  });
  it("bekleme süresi ve 24 saat eşiği", () => {
    const now = Date.parse("2026-12-12T12:00:00Z");
    expect(waiting(new Date(now - 5 * 60000), now)).toEqual({ text: "5 dk", late: false });
    expect(waiting(new Date(now - 3 * 3600e3), now)).toEqual({ text: "3 sa", late: false });
    expect(waiting(new Date(now - 25 * 3600e3), now)).toEqual({ text: "25 sa", late: true });
    expect(waiting(new Date(now - 72 * 3600e3), now).text).toBe("3 gün");
    expect(waiting(null, now)).toEqual({ text: "", late: false });
  });
});
