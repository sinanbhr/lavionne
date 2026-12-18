// Hesabım → Siparişlerim: kart tıklanabilir, değerlendir kısayolu, mobil taşma yok
import { chromium } from "playwright-core";
const B = "http://localhost:3000";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH }); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto(B + "/hesabim/giris"); await p.fill("input[name=email]", "ornek@lavionne.test"); await p.fill("input[name=password]", "Ornek-musteri-2026");
await Promise.all([p.waitForURL((u) => !u.pathname.includes("giris"), { timeout: 15000 }), p.locator("form button[type=submit], form button.btn").first().click()]);
await p.goto(B + "/hesabim/siparisler");
const card = p.locator(".lv-order-main").first();
console.log("cursor", await card.evaluate((e) => getComputedStyle(e).cursor), "detay yazısı", await p.locator("text=Detayı gör").count());
const rv = (await p.locator(".lv-order-review").count()) ? await p.locator(".lv-order-review").first().getAttribute("href") : "(tüm ürünler değerlendirilmiş)"; console.log("değerlendir", rv);
await card.hover(); await p.screenshot({ path: "/tmp/siparislerim.png" });
await Promise.all([p.waitForURL(/\/hesabim\/siparisler\/LV-/), card.click({ position: { x: 300, y: 30 } })]); console.log("tıklama →", new URL(p.url()).pathname);
await p.setViewportSize({ width: 390, height: 844 }); await p.goto(B + "/hesabim/siparisler");
if (await p.locator("text=Tümünü reddet").count()) await p.click("text=Tümünü reddet"); await p.locator(".lv-orders").scrollIntoViewIfNeeded(); console.log("mobil taşma", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); await p.screenshot({ path: "/tmp/siparislerim-m.png" });
console.log("hatalar", errs); await b.close();
