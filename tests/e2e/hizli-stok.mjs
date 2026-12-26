// Ürün listesi: "Hızlı stok" Ekle butonu yatay ve tek satır; ana sayfa/menüde "Circle" kalmadı.
import { chromium } from "playwright-core";
const B = "http://localhost:3000";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
await p.goto(`${B}/admin/giris`);
await p.fill("input[type=email], input[name=email]", "admin@lavionne.test"); await p.fill("input[type=password]", "Lavionne-dev-2026");
await Promise.all([p.waitForURL((u) => !/admin\/giris/.test(u.toString())), p.click("button[type=submit], form button")]);
await p.goto(`${B}/admin/urunler`);
const bx = await p.locator(".lv-qstock .mini:not(.lv-step)").first().boundingBox();
await p.locator(".lv-qstock").first().scrollIntoViewIfNeeded(); await p.screenshot({ path: "/tmp/hizli-stok.png" });
await p.goto(`${B}/`); const home = await p.content();
console.log(JSON.stringify({ ekle: bx, circleHome: (home.match(/Circle/g) || []).length }));
await b.close();
if (!bx || bx.height > 50 || bx.width < bx.height || /Circle/.test(home)) process.exit(1);
