// Ödeme: Circle puanı canlı düşer + çapraz satış tek tıkla ekler
// Hazırlık: psql ... -c "update \"LoyaltyAccount\" set balance=2000 where \"customerId\"=(select id from \"Customer\" where email='ornek@lavionne.test')"
import { chromium } from "playwright-core";
const B = "http://localhost:3000";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH }); const p = await b.newPage({ viewport: { width: 1280, height: 1000 } });
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto(B + "/hesabim/giris"); await p.fill("input[name=email]", "ornek@lavionne.test"); await p.fill("input[name=password]", "Ornek-musteri-2026");
await Promise.all([p.waitForURL((u) => !u.pathname.includes("giris"), { timeout: 15000 }), p.locator("form button[type=submit], form button.btn").first().click()]);
if (await p.locator("text=Tümünü reddet").count()) await p.click("text=Tümünü reddet");
// sepeti tek ürünle hazırla
const cart = await (await p.request.get(B + "/api/cart")).json();
for (const i of (cart.data ?? cart).items) await p.request.post(B + "/api/cart", { data: { variantId: i.variantId, quantity: 0, mode: "set" }, headers: { origin: B } });
await p.goto(B + "/urunler"); await p.locator('a[href^="/urun/"]').first().click(); await p.waitForURL(/\/urun\//);
await p.locator("button:has-text('Sepete ekle')").first().click(); await p.waitForTimeout(800);
await p.goto(B + "/odeme"); await p.waitForSelector(".lv-circle");
const total = async () => (await p.locator(".lv-summary h3").filter({ hasText: "Toplam" }).innerText()).trim();
const t0 = await total(); console.log("önce", t0);
await p.click(".lv-switch"); await p.waitForSelector(".lv-loyalty-line"); await p.waitForTimeout(300);
console.log("puan açık", await total(), "|", await p.locator(".lv-loyalty-line").innerText(), "| kart", await p.locator(".lv-circle-save").innerText());
await p.fill(".lv-circle input[type=number]", "500"); await p.waitForTimeout(900);
console.log("500 puan", await total(), "|", await p.locator(".lv-loyalty-line").innerText());
await p.fill(".lv-circle input[type=number]", "999999"); await p.waitForTimeout(900);
console.log("aşırı değer kırpıldı", await p.locator(".lv-circle input[type=number]").inputValue());
await p.locator(".lv-summary").screenshot({ path: "/tmp/circle.png" });
const xs = p.locator(".lv-summary .lv-xsell li"); console.log("öneri sayısı", await xs.count());
console.log("açık dialog", await p.locator("dialog[open]").count());
if (await xs.count()) { const n = await p.locator(".lv-summary .lineitem").count(); await xs.first().locator("button").click(); await p.waitForTimeout(1500); console.log("ekle sonrası satır", n, "→", await p.locator(".lv-summary .lineitem").count(), "| toplam", await total(), "| puan satırı", await p.locator(".lv-loyalty-line").count()); }
await p.setViewportSize({ width: 390, height: 844 }); await p.reload(); await p.waitForSelector(".lv-circle");
console.log("mobil taşma", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
await p.click(".lv-switch"); await p.waitForTimeout(800); await p.locator(".lv-summary").screenshot({ path: "/tmp/circle-m.png" }); console.log("özet içinde circle", await p.locator(".lv-summary .lv-circle").count(), "| dokunma hedefi", await p.locator(".lv-summary .cart-stepper button").first().evaluate((e) => e.getBoundingClientRect().height));
console.log("hatalar", errs); await b.close();
// Siparişi ver: puan bakiyeden düşmeli
{
  const b2 = await chromium.launch({ executablePath: process.env.CHROME_PATH }); const q = await b2.newPage({ viewport: { width: 1280, height: 1000 } });
  await q.goto(B + "/hesabim/giris"); await q.fill("input[name=email]", "ornek@lavionne.test"); await q.fill("input[name=password]", "Ornek-musteri-2026");
  await Promise.all([q.waitForURL((u) => !u.pathname.includes("giris"), { timeout: 15000 }), q.locator("form button[type=submit], form button.btn").first().click()]);
  if (await q.locator("text=Tümünü reddet").count()) await q.click("text=Tümünü reddet");
  await q.goto(B + "/urunler"); await q.locator('a[href^="/urun/"]').first().click(); await q.waitForURL(/\/urun\//);
  await q.locator("button:has-text('Sepete ekle')").first().click(); await q.waitForTimeout(800);
  await q.goto(B + "/odeme"); await q.waitForSelector(".lv-circle");
  const bal0 = await q.locator(".lv-circle-head strong").innerText();
  await q.click(".lv-switch"); await q.waitForSelector(".lv-circle input[type=number]"); await q.fill(".lv-circle input[type=number]", "1500"); await q.waitForTimeout(1000);
  if (await q.locator("input[name=city]").count()) { await q.fill("input[name=city]", "İstanbul"); await q.fill("input[name=district]", "Kadıköy"); await q.fill("textarea[name=line]", "Moda Cad. No:1"); }
  await q.check("input[name=agree]"); await Promise.all([q.waitForURL((u) => !u.pathname.endsWith("/odeme"), { timeout: 20000 }), q.click("button:has-text('Siparişi onayla')")]);
  console.log("sipariş verildi →", new URL(q.url()).pathname, "| bakiye önce", bal0);
  await b2.close();
}
