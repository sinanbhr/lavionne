import { afterAll, beforeAll, describe, expect, it } from "vitest";
import net from "node:net";
import { __resetSecretsCache } from "@/lib/secrets";
import { smtpTransport } from "@/lib/integrations/messaging";

// Yalnızca AUTH LOGIN sunan, TLS'siz sahte sunucu (isimtescil.net'in davranışı)
let srv: net.Server; let got = "";
beforeAll(async () => {
  srv = net.createServer((s) => {
    let data = false; let auth = 0;
    s.write("220 sahte Mail Server\r\n");
    s.on("data", (d) => {
      for (const l of d.toString().split("\r\n").filter(Boolean)) {
        if (data) { got += l + "\n"; if (l === ".") { data = false; s.write("250 kuyrukta\r\n"); } continue; }
        if (/^EHLO/i.test(l)) s.write("250-sahte\r\n250-AUTH LOGIN\r\n250 SIZE 10485760\r\n");
        else if (/^AUTH LOGIN/i.test(l)) { auth = 1; s.write("334 VXNlcm5hbWU6\r\n"); }
        else if (auth === 1) { auth = 2; got += Buffer.from(l, "base64").toString() + "\n"; s.write("334 UGFzc3dvcmQ6\r\n"); }
        else if (auth === 2) { auth = 3; got += Buffer.from(l, "base64").toString() + "\n"; s.write("235 ok\r\n"); }
        else if (/^DATA/i.test(l)) { data = true; s.write("354 go\r\n"); }
        else if (/^QUIT/i.test(l)) { s.write("221 bye\r\n"); s.end(); }
        else s.write("250 ok\r\n");
      }
    });
  });
  await new Promise<void>((r) => srv.listen(2526, r));
});
afterAll(() => srv.close());

describe("SMTP şifreleme seçimi", () => {
  it("varsayılan: TLS zorunlu, şifresiz sunucuya parola gönderilmez", async () => {
    Object.assign(process.env, { SMTP_HOST: "127.0.0.1", SMTP_PORT: "2526", SMTP_USER: "info@lavionne.com", SMTP_PASSWORD: "parola", SMTP_TLS: "" });
    __resetSecretsCache();
    await expect(smtpTransport().verify()).rejects.toThrow();
    expect(got).not.toContain("parola");
  });
  it("açıkça 'Şifresiz' seçilince AUTH LOGIN ile gönderir", async () => {
    process.env.SMTP_TLS = "none";
    const t = smtpTransport();
    const info = await t.sendMail({ from: "LA VIONNE <info@lavionne.com>", to: "x@y.com", subject: "Test", text: "Merhaba" });
    expect(info.accepted).toEqual(["x@y.com"]);
    expect(got).toContain("info@lavionne.com\nparola");
    t.close();
  });
});
