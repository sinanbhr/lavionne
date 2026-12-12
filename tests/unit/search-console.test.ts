import { describe, expect, it, vi, afterEach } from "vitest";
import { checkProperty, gscStatus, normPerm } from "@/lib/integrations/search-console";

afterEach(() => vi.unstubAllGlobals());

describe("Search Console durumu", () => {
  it("izin düzeyini iki biçimde de tanır", () => {
    expect(normPerm("siteOwner")).toBe("siteowner");
    expect(normPerm("SITE_OWNER")).toBe("siteowner");
  });
  it("meta kodu boş + DNS ile elle bildirilmiş mülkü eksik göstermez, API teyidinden ayırır", () => {
    const s = gscStatus({ gscMethod: "dns", gscVerification: "", gscManual: { at: "2026-12-12T10:00:00Z", method: "dns" } }, false);
    expect(s.tone).toBe("info");
    expect(s.label).toContain("Elle bildirildi");
    expect(s.detail).toContain("API ile teyit edilmedi");
  });
  it("API sahibi diyorsa doğrulandı; erişim var ama sahip değilse uyarı; yoksa hata", () => {
    const base = { at: "x", ok: true, error: null, sites: ["sc-domain:lavionne.com"] };
    expect(gscStatus({ gscApi: { ...base, found: true, permission: "siteowner", owner: true } }, true).tone).toBe("ok");
    expect(gscStatus({ gscApi: { ...base, found: true, permission: "sitefulluser", owner: false } }, true).tone).toBe("warn");
    expect(gscStatus({ gscApi: { ...base, found: false, permission: null, owner: false } }, true).tone).toBe("bad");
  });
  it("hiçbir yöntem yoksa eksik", () => {
    expect(gscStatus({}, false).tone).toBe("bad");
  });
  it("API yanıtından mülkün sahiplik durumunu çıkarır", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ siteEntry: [{ siteUrl: "sc-domain:lavionne.com", permissionLevel: "siteOwner" }, { siteUrl: "https://x.com/", permissionLevel: "siteFullUser" }] }), { status: 200 })));
    const r = await checkProperty("sc-domain:lavionne.com", "tok");
    expect(r).toMatchObject({ ok: true, found: true, owner: true, permission: "siteowner" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ error: { message: "Request had insufficient authentication scopes." } }), { status: 403 })));
    const e = await checkProperty("sc-domain:lavionne.com", "tok");
    expect(e.ok).toBe(false); expect(e.error).toContain("insufficient");
  });
});
