// SEO → Search Console: meta kodu boş + DNS/CNAME, elle bildirim, API bağlantısı yokken durum ayrımı
import { chromium } from "playwright-core";
const B = "http://localhost:3000";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH }); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto(B + "/admin/giris"); await p.fill("input[name=email]", "admin@lavionne.test"); await p.fill("input[name=password]", "Lavionne-dev-2026");
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/admin/giris")), p.click("form button")]);
await p.goto(B + "/admin/seo");
const st = async () => (await p.locator(".lv-gsc-status").innerText()).replace(/\n/g, " | ");
const row = async () => (await p.locator("tr", { hasText: "Search Console doğrulama" }).innerText()).replace(/\s+/g, " ");
console.log("başlangıç:", await st());
const gsc = p.locator("#search-console");
await gsc.locator("input[name=gscMethod][value=dns]").check(); await gsc.locator("input[name=gscVerification]").fill("");
{ const prev = p.url(); await gsc.locator("button:has-text('Kaydet')").click(); await p.waitForURL((u) => u.href !== prev); }
console.log("DNS + boş meta kaydı:", decodeURIComponent(p.url().split(/ok=|hata=/)[1] ?? ""), "|", await st());
{ const prev = p.url(); await p.click("text=Doğrulandı olarak elle bildir"); await p.waitForURL((u) => u.href !== prev); }
console.log("elle bildirim:", await st()); console.log("kontrol listesi:", await row());
const html = await (await p.request.get(B + "/")).text(); console.log("meta etiketi sayfada:", html.includes('name="google-site-verification"'));
console.log("bağlan düğmesi/uyarı:", await gsc.locator("text=Google ile bağlan").count() ? "bağlan düğmesi" : (await gsc.locator("text=Entegrasyon bilgileri").count() ? "istemci bilgisi isteniyor" : "?"));
const r = await p.request.get(B + "/admin/seo/google/baglan", { maxRedirects: 0 }); console.log("bağlan (istemci yokken):", r.status(), decodeURIComponent(r.headers().location ?? ""));
await gsc.locator("input[name=gscMethod][value=meta]").check(); await gsc.locator("input[name=gscVerification]").fill("");
{ const prev = p.url(); await gsc.locator("button:has-text('Kaydet')").click(); await p.waitForURL((u) => u.href !== prev); }
console.log("meta seçip boş bırakma:", decodeURIComponent(p.url().split(/ok=|hata=/)[1] ?? ""));
await p.setViewportSize({ width: 390, height: 844 }); await p.goto(B + "/admin/seo"); console.log("mobil taşma:", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
await p.setViewportSize({ width: 1280, height: 900 }); await p.goto(B + "/admin/seo#search-console"); await p.locator("#search-console").screenshot({ path: "test-results/search-console.png" });
console.log("hatalar", errs); await b.close();
