// Bülten: mağazadan abone ol → onay bağlantısı → kampanya oluştur, önizle, test, gönder → açılma/tıklama, ayrılma
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
const B = "http://localhost:3000";
// Basit psql yardımcısı: $1.. yer tutucuları tek tırnaklı değerlerle doldurulur (yalnızca test verisi)
const q = async (sql, a = []) => {
  const text = sql.replace(/\$(\d+)/g, (_m, i) => `'${String(a[Number(i) - 1]).replace(/'/g, "''")}'`);
  const out = execFileSync("psql", [process.env.DATABASE_URL, "-At", "-c", `select coalesce(json_agg(t),'[]') from (${text}) t`]).toString().trim();
  return JSON.parse(out || "[]");
};
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
const email = `bulten+${Date.now()}@lavionne.test`;
// 1) mağaza formu
await p.goto(B + "/#bulten"); if (await p.locator("text=Tümünü reddet").count()) await p.click("text=Tümünü reddet");
await p.fill("#bulten input[name=email]", email); await p.check("#bulten input[name=consent]");
await p.click("#bulten button[type=submit], #bulten form button"); await p.waitForTimeout(1500);
console.log("form mesajı:", await p.locator("#newsletterMsg").innerText());
const [m] = await q(`select data->>'link' as link from "OutboundMessage" where "to"=$1 and "templateKey"='newsletter_confirm' order by "createdAt" desc limit 1`, [email]);
console.log("onay e-postası kuyrukta:", !!m);
const conf = await p.request.get(B + "/admin/iletisim-onizleme?anahtar=newsletter_confirm"); console.log("onay e-postası önizleme (anon 401 beklenir):", conf.status());
await p.goto(m.link.replace(/^https?:\/\/[^/]+/, B)); await p.waitForTimeout(800);
console.log("onay sonrası adres:", new URL(p.url()).search, "| mesaj:", await p.locator("#newsletterMsg").innerText());
const [s] = await q(`select status, "unsubToken" from "NewsletterSubscriber" where email=$1`, [email]); console.log("abone durumu:", s.status);
// 2) yönetim
await p.goto(B + "/admin/giris"); await p.fill("input[name=email]", "admin@lavionne.test"); await p.fill("input[name=password]", "Lavionne-dev-2026");
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/admin/giris")), p.click("form button")]);
await p.goto(B + "/admin/bulten"); console.log("kampanya sekmesi:", await p.locator(".lv-tabs a.active").innerText());
await p.click("text=Yeni kampanya"); await p.waitForURL(/kampanya\/yeni/);
await p.fill("input[name=name]", "E2E Aralık"); await p.fill("input[name=subject]", "Kış koleksiyonu geldi");
await p.fill("input[name=heading]", "Kış [[notları.]]"); await p.fill("textarea[name=body]", "Atölyemizden yeni parçalar.\n\nSınırlı sayıda.");
await p.selectOption("select[name=heroUrl]", { index: 1 });
const picks = p.locator(".lv-pick input"); for (let i = 0; i < Math.min(3, await picks.count()); i++) await picks.nth(i).check();
await p.check("input[name=audience][value=ALL]");
await Promise.all([p.waitForURL(/kampanya\/(?!yeni)/), p.click("text=Taslağı oluştur ve önizle")]);
const cid = new URL(p.url()).pathname.split("/").pop(); console.log("taslak:", decodeURIComponent(p.url().split("ok=")[1] ?? ""));
const pv = await p.request.get(`${B}/admin/bulten-onizleme?id=${cid}`); const h = await pv.text();
console.log("önizleme:", pv.status(), "| başlık italik:", h.includes("notları.</i>"), "| ürün kartı:", (h.match(/İncele →/g) ?? []).length, "| ayrılma:", h.includes("Abonelikten ayrıl"), "| {{ yok:", !h.includes("{{"));
await p.fill(".lv-inline input[name=to]", "test@lavionne.test"); { const prev = p.url(); await p.click("button:has-text(\"Test gönder\")"); await p.waitForURL((u) => u.href !== prev); }
console.log("test:", decodeURIComponent((p.url().split(/ok=|hata=/)[1]) ?? ""));
await p.setViewportSize({ width: 390, height: 844 }); console.log("mobil taşma (oluşturucu):", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); await p.setViewportSize({ width: 1280, height: 900 });
await p.screenshot({ path: "test-results/bulten-olusturucu.png", fullPage: true });
await p.check("input[name=onay]"); { const prev = p.url(); await p.click("button:has-text('Gönder / zamanla')"); await p.waitForURL((u) => u.href !== prev); }
console.log("gönder:", decodeURIComponent(p.url().split(/ok=|hata=/)[1] ?? ""));
await p.setViewportSize({ width: 390, height: 844 }); console.log("mobil taşma (rapor):", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); await p.setViewportSize({ width: 1280, height: 900 });
console.log("worker bekleniyor…"); await new Promise((r) => setTimeout(r, Number(process.env.WAIT ?? 0)));
const [d] = await q(`select id, status from "NewsletterDelivery" where "campaignId"=$1 and email=$2`, [cid, email]);
console.log("teslim:", d?.status);
if (d) {
  const anon = await chromium.launch({ executablePath: process.env.CHROME_PATH }); const a = await anon.newPage();
  const px = await a.request.get(`${B}/api/bulten/acilis/${d.id}`); console.log("piksel:", px.status(), px.headers()["content-type"]);
  const ck = await a.request.get(`${B}/api/bulten/tik/${d.id}?u=${encodeURIComponent(B + "/urunler?utm_source=bulten")}`, { maxRedirects: 0 }); console.log("tık yönlendirme:", ck.status(), ck.headers().location);
  const evil = await a.request.get(`${B}/api/bulten/tik/${d.id}?u=${encodeURIComponent("https://kotu.example/x")}`, { maxRedirects: 0 }); console.log("dış site engeli:", evil.headers().location);
  await anon.close();
}
await p.goto(`${B}/admin/bulten/kampanya/${cid}`); console.log("rapor:", (await p.locator(".x-kpi").allInnerTexts()).map((t) => t.replace(/\n/g, " ")).join(" | "));
await p.screenshot({ path: "test-results/bulten-rapor.png", fullPage: true });
await p.goto(`${B}/api/newsletter/ayril?t=${s.unsubToken}`); console.log("ayrılma:", new URL(p.url()).search);
const [s2] = await q(`select status from "NewsletterSubscriber" where email=$1`, [email]); console.log("abone durumu:", s2.status);
console.log("hatalar", errs); await b.close();
