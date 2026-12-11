import { describe, expect, it } from "vitest";
import { attributionFromLanding, channelOf, gaClientIdFromCookie, parseAttributionCookie, sanitizeAttribution } from "@/lib/attribution";

const land = (q: string, ref = "") => attributionFromLanding(new URL(`https://lavionne.com/urun/x${q}`), ref, "lavionne.com");

describe("trafik kaynağı", () => {
  it("UTM ve gclid'i yakalar, Google Ads kanalına atar", () => {
    const a = land("?utm_source=Google&utm_medium=cpc&utm_campaign=kis-koleksiyon&gclid=Cj0abc");
    expect(a).toMatchObject({ source: "google", medium: "cpc", campaign: "kis-koleksiyon", gclid: "Cj0abc", landing: "/urun/x" });
    expect(channelOf(a)).toBe("Google Ads");
  });
  it("yalnızca gclid varsa google/cpc sayar", () => expect(land("?gclid=X1")).toMatchObject({ source: "google", medium: "cpc" }));
  it("Google aramadan gelen organik, Instagram'dan gelen sosyal", () => {
    expect(channelOf(land("", "https://www.google.com/"))).toBe("Google organik");
    expect(channelOf(land("", "https://l.instagram.com/"))).toBe("Sosyal medya");
    expect(channelOf(land("?fbclid=abc", "https://l.instagram.com/"))).toBe("Meta reklam");
    expect(channelOf(land("", "https://blog.ornek.com/yazi"))).toBe("Yönlendirme");
  });
  it("doğrudan giriş ve kendi sitesinden gelen null döner (mevcut kaynağın üzerine yazılmaz)", () => {
    expect(land("")).toBeNull();
    expect(land("", "https://lavionne.com/urunler")).toBeNull();
    expect(channelOf(null)).toBe("Doğrudan");
  });
  it("e-posta ve SMS kampanyaları", () => {
    expect(channelOf({ source: "bulten", medium: "email" })).toBe("E-posta");
    expect(channelOf({ source: "netgsm", medium: "sms" })).toBe("SMS");
  });
  it("çerezdeki değerleri temizler; pazarlama rızası yoksa tıklama kimliklerini atar", () => {
    const raw = encodeURIComponent(JSON.stringify({ source: "google<script>", medium: "CPC", gclid: "abc", evil: "x", campaign: "a".repeat(400) }));
    const withIds = parseAttributionCookie(raw, true)!;
    expect(withIds.source).toBe("googlescript");
    expect(withIds.medium).toBe("cpc");
    expect(withIds.campaign!.length).toBe(150);
    expect((withIds as Record<string, unknown>).evil).toBeUndefined();
    expect(withIds.gclid).toBe("abc");
    expect(parseAttributionCookie(raw, false)!.gclid).toBeUndefined();
    expect(parseAttributionCookie("bozuk%", true)).toBeNull();
    expect(sanitizeAttribution(null)).toBeNull();
  });
  it("_ga çerezinden client_id çıkarır", () => {
    expect(gaClientIdFromCookie("GA1.1.123456789.1700000000")).toBe("123456789.1700000000");
    expect(gaClientIdFromCookie("bozuk")).toBeNull();
    expect(gaClientIdFromCookie(undefined)).toBeNull();
  });
});
