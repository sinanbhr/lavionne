// Hikâyemiz: görsel yerleşim, metin bölümleri ve panelden düzen ayarı.
import { chromium } from "playwright-core";
const B = "http://localhost:3000", OUT = process.argv[2] || "/tmp";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
let fail = 0; const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) fail++; };
const errs = [];
for (const [w, n] of [[1440, "masaustu"], [390, "mobil"]]) {
  const p = await b.newPage({ viewport: { width: w, height: 900 } }); p.on("pageerror", (e) => errs.push(e.message));
  await p.goto(B + "/hikayemiz");
  ok(await p.locator(".lv-st-hero h1").count() === 1, `${n}: açılış başlığı`);
  ok(await p.locator(".lv-st-values > div").count() === 3, `${n}: 3 değer`);
  ok(await p.locator(".lv-st-split").count() >= 2, `${n}: görsel+metin bölümleri`);
  ok(await p.locator(".lv-st-quote blockquote").count() === 1, `${n}: alıntı`);
  ok(await p.locator(".lv-st-cta a").count() === 1, `${n}: koleksiyon butonu`);
  const t = await p.locator("main").innerText();
  ok(!/(^|\n)\s*#/.test(t), `${n}: ham # yok`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) === 0, `${n}: taşma yok`);
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 300) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } });
  await p.waitForTimeout(600);
  const loaded = await p.waitForFunction(() => [...document.querySelectorAll(".lv-st img")].every((i) => i.complete && i.naturalWidth > 0), null, { timeout: 8000 }).then(() => true, () => false);
  ok(loaded, `${n}: tüm görseller yüklendi`);
  await p.addStyleTag({ content: ".v6-cookie{display:none!important}" });
  await p.screenshot({ path: `${OUT}/hikayemiz-${n}.png`, fullPage: true });
}
const a = await b.newPage({ viewport: { width: 1440, height: 900 } });
await a.goto(B + "/admin/giris"); await a.fill("input[name=email]", "admin@lavionne.test"); await a.fill("input[name=password]", "Lavionne-dev-2026");
await a.click("form button"); await a.waitForURL((u) => !u.pathname.startsWith("/admin/giris"));
await a.goto(B + "/admin/blog"); const href = await a.locator('tr:has-text("Hikâyemiz") a[href^="/admin/blog/sayfa/"]').first().getAttribute("href");
await a.goto(B + href);
ok(await a.locator("text=Sayfa düzeni ve görseller").count() === 1, "panelde düzen bölümü");
await a.fill('input[name=quote]', "Test alıntısı, kendine özgü.");
const before = a.url();
await Promise.all([a.waitForURL((u) => u.href !== before && /ok=|hata=/.test(u.search)), a.locator('button:has-text("Düzeni kaydet")').click()]);
ok((await a.locator(".admin-flash").textContent()).includes("kaydedildi"), "düzen kaydedildi");
await a.goto(B + "/hikayemiz"); ok((await a.locator(".lv-st-quote blockquote").textContent()).includes("Test alıntısı"), "alıntı sayfada güncellendi");
// geri al
await a.goto(B + href); await a.fill('input[name=quote]', "Gerçek güzellik, birbirinin aynısı olmakta değil, kendine özgü olmaktadır.");
const b2 = a.url(); await Promise.all([a.waitForURL((u) => u.href !== b2 && /ok=|hata=/.test(u.search)), a.locator('button:has-text("Düzeni kaydet")').click()]);
ok(errs.length === 0, "sayfa hatası yok " + errs.join(" | "));
await b.close(); process.exit(fail ? 1 : 0);
