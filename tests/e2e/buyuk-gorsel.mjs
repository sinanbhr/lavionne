// Büyük (1 MB üstü) görsel yükleme: kategori formu hata vermeden kaydeder.
import { chromium } from "playwright-core";
const B = "http://localhost:3000", IMG = process.env.IMG || "/tmp/big.jpg";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const a = await (await b.newContext()).newPage();
await a.goto(B + "/admin/giris"); await a.fill("input[name=email]", "admin@lavionne.test"); await a.fill("input[name=password]", "Lavionne-dev-2026");
await a.click("form button"); await a.waitForURL((u) => !u.pathname.startsWith("/admin/giris"));
await a.goto(B + "/admin/kategoriler?yeni=1#form");
const f = a.locator("form:has(input[type=file])").first();
await f.locator("input[name=name]").fill(`Büyük görsel ${Date.now()}`);
await f.locator("input[type=file]").first().setInputFiles(IMG);
await Promise.all([a.waitForLoadState("networkidle"), f.locator("button.btn, button.primary, button").last().click()]);
await a.waitForTimeout(3000);
const txt = await a.locator("body").innerText();
console.log(a.url(), /couldn.t load|server error|Application error/i.test(txt) ? "HATA" : (await a.locator(".admin-flash").first().textContent().catch(() => "flash yok")));
await b.close();
