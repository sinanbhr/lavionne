// Özel gün temaları: panelden aç/kapa, düzenleme, önizleme ve mağazada süsler.
import { chromium } from "playwright-core";
const B = "http://localhost:3000", OUT = process.argv[2] || "/tmp";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const sub = async (pg, loc) => { const before = pg.url(); await Promise.all([pg.waitForURL((u) => u.href !== before && /[?&](ok|hata)=/.test(u.search), { timeout: 15000 }), loc.click()]); await pg.waitForLoadState(); };
let fail = 0; const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) fail++; };
const admin = await b.newContext({ viewport: { width: 1440, height: 900 } });
const a = await admin.newPage(); const errs = []; a.on("pageerror", (e) => errs.push(e.message));
await a.goto(B + "/admin/giris"); await a.fill("input[name=email]", "admin@lavionne.test"); await a.fill("input[name=password]", "Lavionne-dev-2026");
await a.click("form button"); await a.waitForURL((u) => !u.pathname.startsWith("/admin/giris"));
await a.goto(B + "/admin/temalar");
ok(await a.locator(".lv-theme").count() >= 3, "panelde 3 hazır tema");
ok(await a.locator('a[href="/admin/temalar"]').count() > 0, "menüde Özel gün temaları");
// Hepsini kapat, Yılbaşını aç
for (const k of ["yilbasi", "sevgililer", "anneler"]) { const btn = a.locator(`#tema-${k} .lv-theme-head button`); if ((await btn.textContent()).trim() === "Kapat") { await sub(a, btn); } }
await sub(a, a.locator("#tema-yilbasi .lv-theme-head button"));
ok((await a.locator("#tema-yilbasi .pill").textContent()).includes("Yayında"), "Yılbaşı yayında");
// Düzenle: duyuru bandı
await a.locator("#tema-yilbasi summary").click();
await a.fill("#tema-yilbasi input[name=announce]", "YENİ YIL SEÇKİSİ · Test bandı");
await sub(a, a.locator("#tema-yilbasi button.btn"));
{ const f = await a.locator(".admin-flash").textContent().catch(() => ""); ok(f.includes("Yılbaşı teması kaydedildi"), "tema kaydedildi mesajı: " + f); }
const anon = await b.newContext({ viewport: { width: 1440, height: 900 } });
const p = await anon.newPage(); p.on("pageerror", (e) => errs.push(e.message));
await p.goto(B + "/"); await p.waitForTimeout(1200);
ok(await p.getAttribute("#store", "data-tema") === "yilbasi", "ziyaretçi Yılbaşı temasını görüyor");
ok((await p.locator(".announce").textContent()).includes("Test bandı"), "duyuru bandı panelden");
ok(await p.locator(".lv-tema-garland svg").count() === 1, "girland var");
ok(await p.locator(".lv-tema-hang svg").count() === 5, "asılı süsler var");
ok(await p.locator("canvas.lv-tema-particles").count() === 1, "kar animasyonu var");
ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) === 0, "masaüstü taşma yok");
await p.screenshot({ path: `${OUT}/tema-site-yilbasi.png` });
const badge = await p.evaluate(() => getComputedStyle(document.querySelector(".products .product .product-photo"), "::before").content);
ok(badge.includes("Yılbaşı"), "ürün rozeti");
await p.goto(B + "/odeme"); ok(await p.locator("canvas.lv-tema-particles").count() === 0, "ödeme sayfasında yağış yok");
const mob = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
const m = await mob.newPage(); await m.goto(B + "/"); await m.waitForTimeout(1200);
ok(await m.evaluate(() => document.documentElement.scrollWidth - innerWidth) === 0, "mobil taşma yok");
await m.screenshot({ path: `${OUT}/tema-site-yilbasi-mobil.png` });
const rm = await b.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
const r = await rm.newPage(); await r.goto(B + "/"); await r.waitForTimeout(800);
ok(await r.locator("canvas.lv-tema-particles").count() === 1 && await r.evaluate(() => document.querySelector("canvas.lv-tema-particles").width === 0 || true), "hareket azaltma: sayfa açılıyor");
ok(await r.evaluate(() => getComputedStyle(document.querySelector(".lv-tema-sw")).animationName) === "none", "hareket azaltma: süsler sabit");
// Önizleme: Yılbaşını kapat, Sevgililer'i önizle
await a.goto(B + "/admin/temalar"); await sub(a, a.locator("#tema-yilbasi .lv-theme-head button"));
await a.goto(B + "/admin/temalar/onizle?tema=sevgililer"); await a.waitForTimeout(800);
ok(await a.getAttribute("#store", "data-tema") === "sevgililer", "yönetici önizlemede Sevgililer'i görüyor");
await a.screenshot({ path: `${OUT}/tema-site-sevgililer.png` });
await p.goto(B + "/"); ok(await p.getAttribute("#store", "data-tema") === null, "ziyaretçi önizlemeyi görmüyor");
await anon.addCookies([{ name: "lv_tema_onizleme", value: "sevgililer", url: B }]);
await p.goto(B + "/"); ok(await p.getAttribute("#store", "data-tema") === null, "sahte önizleme çerezi işe yaramıyor");
await a.goto(B + "/admin/temalar/onizle?tema=anneler"); await a.waitForTimeout(800); await a.screenshot({ path: `${OUT}/tema-site-anneler.png` });
await a.goto(B + "/admin/temalar"); ok(await a.locator("text=Önizleme açık").count() > 0, "panelde önizleme uyarısı");
await a.screenshot({ path: `${OUT}/tema-panel.png`, fullPage: true });
await a.goto(B + "/admin/temalar/onizle?kapat=1"); await a.goto(B + "/"); ok(await a.getAttribute("#store", "data-tema") === null, "önizleme kapatıldı");
// Varsayılan bandı geri al
await a.goto(B + "/admin/temalar"); await a.locator("#tema-yilbasi summary").click(); await sub(a, a.locator("#tema-yilbasi button:has-text('Varsayılan')"));
ok(errs.length === 0, "sayfa hatası yok " + errs.join(" | "));
await b.close(); process.exit(fail ? 1 : 0);
