// Mağaza kampanya alanları: panelden aç (görsel yükle), mağazada A/B/C görünür, tıklama sayılır ve yönlendirir, mobilde taşma yok.
import { chromium } from "playwright-core";
const B = "http://localhost:3000", OUT = process.argv[2] || "/tmp";
const IMG = ["public/media/demo/urun-1.webp", "public/media/demo/urun-3.webp", "public/media/demo/urun-2.webp", "public/media/demo/urun-3.webp"];
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const sub = async (pg, loc) => { const before = pg.url(); await Promise.all([pg.waitForURL((u) => u.href !== before && /[?&](ok|hata)=/.test(u.search), { timeout: 20000 }), loc.click()]); await pg.waitForLoadState(); };
let fail = 0; const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) fail++; };
const errs = [];
const a = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); a.on("pageerror", (e) => errs.push(e.message));
await a.goto(B + "/admin/giris"); await a.fill("input[name=email]", "admin@lavionne.test"); await a.fill("input[name=password]", "Lavionne-dev-2026");
await a.click("form button"); await a.waitForURL((u) => !u.pathname.startsWith("/admin/giris"));
await a.goto(B + "/admin/vitrin");
ok(await a.locator(".lv-promo-admin").count() === 4, "panelde 4 kampanya alanı");
const keys = ["hero", "card", "duo1", "duo2"];
for (const [i, k] of keys.entries()) {
  await a.goto(B + "/admin/vitrin");
  const d = a.locator(`#kampanya-${k}`); await d.locator("summary").click();
  await d.locator("input[name=active]").check();
  if (k === "hero") { await d.locator("input[name=title]").fill("Işığı hediye et,"); await d.locator("input[name=endsAt]").fill("2027-01-31T23:59"); await d.locator("input[name=href]").fill("/koleksiyonlar/x?utm_campaign=test"); }
  if (k === "card") await d.locator("input[name=position]").fill("2");
  await d.locator("input[name=image]").setInputFiles(IMG[i]);
  await sub(a, d.locator("button.btn"));
  ok((await a.locator(".admin-flash").textContent()).includes("yayında"), `${k} yayında`);
}
// Hatalı bağlantı reddedilir
await a.goto(B + "/admin/vitrin"); const d2 = a.locator("#kampanya-duo2"); await d2.locator("summary").click();
await d2.locator("input[name=href]").fill("//kotu.com"); await sub(a, d2.locator("button.btn"));
ok((await a.locator(".admin-flash").textContent()).includes("Bağlantı"), "güvensiz bağlantı reddedildi");
await a.screenshot({ path: `${OUT}/kampanya-admin.png`, fullPage: true });

const c = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); c.on("pageerror", (e) => errs.push(e.message));
await c.goto(B + "/urunler"); if (await c.locator("text=Tümünü reddet").count()) await c.click("text=Tümünü reddet");
ok(await c.locator(".lv-promo-hero").count() === 1, "A üst vitrin görünüyor");
ok((await c.locator(".lv-promo-hero .timer").textContent()).startsWith("BİTİŞE"), "geri sayım");
const kids = await c.locator(".products > *").evaluateAll((els) => els.map((e) => e.className));
ok(kids[2]?.includes("lv-promo-card-wrap"), `B kart 2. üründen sonra (${kids.slice(0, 4).join(" | ")})`);
ok(await c.locator(".lv-promo-duo-item").count() === 2, "C ikili kutu");
await c.locator(".lv-promo-hero").scrollIntoViewIfNeeded(); await c.waitForTimeout(800);
await c.screenshot({ path: `${OUT}/kampanya-masaustu.png`, fullPage: true });
await Promise.all([c.waitForURL(/\/koleksiyonlar\/x\?utm_campaign=test/), c.click(".lv-promo-hero")]);
ok(true, "tıklama kayıtlı bağlantıya yönlendirdi");
const st = await (await fetch(B + "/api/kampanya/hero", { redirect: "manual" })).headers.get("location"); ok(st?.endsWith("/koleksiyonlar/x?utm_campaign=test"), "yönlendirme sunucu kaydından");
await c.goto(B + "/koleksiyonlar/" + (process.env.KAT || "isik-mum"));
ok(await c.locator(".lv-promo-hero").count() === 1, "kategori sayfasında da görünüyor");
await c.setViewportSize({ width: 390, height: 844 }); await c.goto(B + "/urunler");
ok(await c.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, "390px taşma yok");
await c.screenshot({ path: `${OUT}/kampanya-mobil.png`, fullPage: true });
await a.goto(B + "/admin/reklam"); ok(await a.locator("text=Mağaza kampanya alanları (son 30 gün)").count() === 1, "Reklam ve kârlılık raporunda");
const heroRow = await a.locator("tr", { hasText: "A · Üst vitrin" }).textContent(); ok(/1/.test(heroRow), `sayaç: ${heroRow}`);
console.log("hatalar", errs); await b.close(); if (fail || errs.length) process.exit(1);
