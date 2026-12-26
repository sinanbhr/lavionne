// Teslim edilen siparişte değerlendirme daveti durumu + yeniden gönder
import { chromium } from "playwright-core";
const B = "http://localhost:3000"; const ID = process.argv[2];
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH }); const p = await b.newPage({ viewport: { width: 1200, height: 1400 } });
const errs = []; p.on("pageerror", (e) => errs.push(e.message));
await p.goto(B + "/admin/giris"); await p.fill("input[name=email]", "admin@lavionne.test"); await p.fill("input[name=password]", "Lavionne-dev-2026");
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/admin/giris")), p.click("form button")]);
await p.goto(`${B}/admin/siparisler/${ID}`);
const before = await p.locator("text=/Değerlendirme daveti|henüz değerlendirme daveti/").first().innerText(); console.log("önce:", before);
if (/daveti gönderildi\.$/.test(before)) throw new Error("eski yanıltıcı metin");
await p.click("text=/Daveti yeniden gönder|Değerlendirme daveti gönder/");
await p.waitForURL(/ok=/); console.log("bildirim:", decodeURIComponent(p.url().split("ok=")[1]));
await p.waitForTimeout(4000); await p.reload();
console.log("sonra:", await p.locator("text=/Değerlendirme daveti \\(/").first().innerText());
const pv = await p.request.get(`${B}/admin/iletisim-onizleme?anahtar=delivered`); const h = await pv.text();
console.log("önizleme", pv.status(), h.includes("Deneyiminizi paylaşın"), h.includes("degerlendir=1"));
await p.screenshot({ path: "/tmp/davet.png", fullPage: false }); console.log("hatalar", errs); await b.close();
