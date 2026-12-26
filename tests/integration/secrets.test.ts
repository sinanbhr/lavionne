import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { encrypt } from "@/lib/crypto";
import { __resetSecretsCache, cfg, cfgSet, fieldStates, loadSecrets, saveSecrets } from "@/lib/secrets";
import { paytrProvider } from "@/lib/integrations/payment";
import { resetDb } from "./helpers";

describe("panelden girilen entegrasyon bilgileri", () => {
  beforeEach(async () => { await resetDb(); await db.setting.deleteMany({ where: { key: "integrations_enc" } }); __resetSecretsCache(); });
  afterEach(() => { delete process.env.SMTP_HOST; __resetSecretsCache(); });

  it("şifreli saklanır, düz metin veritabanında görünmez; gizli alan ekrana geri verilmez", async () => {
    const staff = await db.staffUser.create({ data: { email: "o@lv.test", name: "Sahip", role: "OWNER", passwordHash: "x" } });
    const changed = await saveSecrets({ SMTP_HOST: "smtp.lavionne.com", SMTP_PASSWORD: "Cok-Gizli-Parola-123", MAIL_FROM: "LA VIONNE <info@lavionne.com>" }, staff.id);
    expect(changed.sort()).toEqual(["MAIL_FROM", "SMTP_HOST", "SMTP_PASSWORD"]);
    const row = await db.setting.findUniqueOrThrow({ where: { key: "integrations_enc" } });
    expect(JSON.stringify(row.value)).not.toContain("Cok-Gizli");
    expect(JSON.stringify(row.value)).not.toContain("smtp.lavionne.com");
    await loadSecrets(0);
    expect(cfg("SMTP_PASSWORD")).toBe("Cok-Gizli-Parola-123");
    const st = await fieldStates();
    expect(JSON.stringify(st)).not.toContain("Cok-Gizli");
    expect(st.SMTP_PASSWORD).toMatchObject({ source: "panel", hint: "••••23", by: staff.id });
    expect(st.SMTP_HOST).toMatchObject({ source: "panel", value: "smtp.lavionne.com" });
    // aynı değer tekrar kaydedilince değişiklik sayılmaz; boş gizli alan dokunulmaz
    expect(await saveSecrets({ SMTP_HOST: "smtp.lavionne.com", SMTP_PASSWORD: undefined }, staff.id)).toEqual([]);
  });

  it("panel değeri ortam değişkeninden önce gelir; silinince ortam değişkenine döner", async () => {
    process.env.SMTP_HOST = "env.example.com";
    await loadSecrets(0);
    expect(cfg("SMTP_HOST")).toBe("env.example.com");
    await saveSecrets({ SMTP_HOST: "smtp.lavionne.com" }, "s");
    await loadSecrets();
    expect(cfg("SMTP_HOST")).toBe("smtp.lavionne.com");
    await saveSecrets({ SMTP_HOST: "" }, "s");
    await loadSecrets();
    expect(cfg("SMTP_HOST")).toBe("env.example.com");
  });

  it("şifreli değer başka alana taşınırsa çözülmez; bilinmeyen alan kaydedilmez", async () => {
    await saveSecrets({ PAYTR_MERCHANT_KEY: "anahtar", NOT_A_FIELD: "x" }, "s");
    const row = await db.setting.findUniqueOrThrow({ where: { key: "integrations_enc" } });
    const v = row.value as Record<string, { c: string; at: string }>;
    expect(v.NOT_A_FIELD).toBeUndefined();
    await db.setting.update({ where: { key: "integrations_enc" }, data: { value: { PAYTR_MERCHANT_SALT: v.PAYTR_MERCHANT_KEY!, IYZICO_API_KEY: { c: encrypt("bozuk"), at: "" } } } });
    await loadSecrets(0);
    expect(cfg("PAYTR_MERCHANT_SALT")).toBeUndefined();
    expect((await fieldStates()).PAYTR_MERCHANT_SALT!.broken).toBe(true);
  });

  it("ödeme sağlayıcısı panelden girilen bilgileri kullanır", async () => {
    expect(paytrProvider.configured()).toBe(false);
    await saveSecrets({ PAYTR_MERCHANT_ID: "123456", PAYTR_MERCHANT_KEY: "k", PAYTR_MERCHANT_SALT: "s", PAYTR_TEST_MODE: "1" }, "s");
    await loadSecrets();
    expect(cfgSet("PAYTR_MERCHANT_ID", "PAYTR_MERCHANT_KEY", "PAYTR_MERCHANT_SALT")).toBe(true);
    expect(paytrProvider.configured()).toBe(true);
    expect(paytrProvider.mode()).toBe("sandbox");
  });
});
