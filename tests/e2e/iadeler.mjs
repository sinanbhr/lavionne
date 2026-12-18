// İade ve değişim: müşteri talebi → yönetim onayı → ürün kontrolü → kısmi iade → müşteri itirazı → yanıt.
// Ön koşul: ornek@lavionne.test için teslim edilmiş, iade edilebilir adedi olan bir sipariş (env SIPARIS, varsayılan LV-100014).
import { chromium } from "playwright-core";
const B = "http://localhost:3000", OUT = process.argv[2] || "/tmp", NO = process.env.SIPARIS || "LV-100014", IMG = process.env.IMG;
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const sub = async (pg, loc) => { const before = pg.url(); await Promise.all([pg.waitForURL((u) => u.href !== before && /[?&](ok|hata)=/.test(u.search), { timeout: 20000 }), loc.click()]); await pg.waitForLoadState(); };
let fail = 0; const ok = (c, m) => { console.log((c ? "✓ " : "✗ ") + m); if (!c) fail++; };
const errs = [];

const cu = await (await b.newContext({ viewport: { width: 1280, height: 900 } })).newPage(); cu.on("pageerror", (e) => errs.push(e.message));
await cu.goto(B + "/hesabim/giris"); await cu.fill("input[name=email]", "ornek@lavionne.test"); await cu.fill("input[name=password]", "Ornek-musteri-2026");
await Promise.all([cu.waitForURL((u) => !u.pathname.includes("giris"), { timeout: 15000 }), cu.locator("form button.btn").first().click()]);
await cu.goto(`${B}/hesabim/siparisler/${NO}`);
if (await cu.locator("text=Tümünü reddet").count()) await cu.click("text=Tümünü reddet");
ok(await cu.locator("#iade").count() === 1, "sipariş detayında İade ve değişim kartı");
await cu.click(`a[href="/hesabim/siparisler/${NO}/iade"]`); await cu.waitForURL(/\/iade$/);
ok(await cu.locator(".lv-ret-type label").count() === 2, "İade / Değişim seçimi");
await cu.setViewportSize({ width: 390, height: 844 }); ok(await cu.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, "390px talep formu taşma yok"); await cu.screenshot({ path: `${OUT}/iade-form-mobil.png`, fullPage: true }); await cu.setViewportSize({ width: 1280, height: 900 });
await cu.locator(".lv-ret-type label").nth(1).click();
const qty = await cu.locator(".lv-ret-qty span").first().textContent();
if (qty === "0") await cu.locator(".lv-ret-qty button[aria-label=Artır]").first().click();
ok(await cu.locator(".lv-ret-ex select").count() === 1, "değişimde yerine ürün seçimi görünür");
await cu.locator(".lv-ret-type label").nth(0).click();
await cu.selectOption(".lv-ret-form select >> nth=0", "BEGENMEDIM");
await cu.locator(".lv-ret-form fieldset >> nth=2").locator("label", { hasText: "Kullanıldı" }).click();
ok(await cu.locator(".lv-warn").isVisible(), "kullanıldı seçilince uyarı");
if (IMG) await cu.setInputFiles(".lv-ret-form input[type=file]", IMG);
await cu.fill(".lv-ret-form textarea", "Kokusunu beğenmedim, bir akşam yaktım.");
await cu.screenshot({ path: `${OUT}/iade-form.png`, fullPage: true });
await Promise.all([cu.waitForURL(/\/hesabim\/iadeler\/IA-/, { timeout: 20000 }), cu.click(".lv-ret-form button.btn")]);
const RET = cu.url().split("/").pop(); ok(/^IA-\d+$/.test(RET), `talep oluştu ${RET}`);
ok(await cu.locator(".lv-ret-steps li.now").textContent() === "Talep alındı", "durum adımı: Talep alındı");
if (IMG) ok(await cu.locator(".lv-ret-thumbs img").count() === 1, "fotoğraf talepte görünüyor");

const ad = await (await b.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); ad.on("pageerror", (e) => errs.push(e.message));
await ad.goto(B + "/admin/giris"); await ad.fill("input[name=email]", "admin@lavionne.test"); await ad.fill("input[name=password]", "Lavionne-dev-2026");
await ad.click("form button"); await ad.waitForURL((u) => !u.pathname.startsWith("/admin/giris"));
await ad.goto(B + "/admin/kargo"); ok(await ad.locator('a[href="/admin/kargo/iadeler"]').count() > 0, "Kargo ve iade ekranında talepler bağlantısı");
await ad.goto(B + "/admin/kargo/iadeler");
const row = ad.locator("tr", { hasText: RET }); ok(await row.count() === 1, "talep listede");
await row.locator("a", { hasText: "Aç" }).click(); await ad.waitForURL(/\/admin\/kargo\/iadeler\/c/);
await ad.screenshot({ path: `${OUT}/iade-admin-talep.png`, fullPage: true });
await sub(ad, ad.locator("button", { hasText: "Onayla" }));
ok((await ad.locator(".admin-flash").textContent()).includes("onaylandı"), "onaylandı");
await ad.locator("input[name=used]").check(); await ad.locator("input[name=resellable]").uncheck();
await ad.fill("form textarea[name=note]", "Fitil yakılmış, üst yüzeyde erime var.");
if (IMG) await ad.setInputFiles("form input[name=photos]", IMG);
await sub(ad, ad.locator("button", { hasText: "Teslim alındı" }));
ok(await ad.locator("text=Kullanılmış").count() > 0, "kontrol kaydı (kullanılmış)");
ok(await ad.locator("input[value=PARTIAL_REFUND]").isChecked(), "kullanılmış üründe kısmi iade önerilir");
await ad.fill("input[name=deduction]", "150,00"); await ad.fill(".lv-ret-decide textarea[name=note]", "Mum yaklaşık 2 saat yakılmış.");
await sub(ad, ad.locator("button", { hasText: "Kararı kaydet" }));
const flash = await ad.locator(".admin-flash").textContent(); ok(flash.includes("para iadesi başlatıldı"), `karar: ${flash}`);
ok(await ad.locator("text=Para iadesi").count() > 0, "para iadesi paneli");
await ad.screenshot({ path: `${OUT}/iade-admin-karar.png`, fullPage: true });

// İşçi para iadesini işler (mock ödeme → tamamlandı). İşçi yoksa sırada görünür.
await cu.goto(`${B}/hesabim/iadeler/${RET}`);
ok((await cu.locator("h2", { hasText: "Sonuç" }).textContent()).includes("Kısmi iade"), "müşteri sonucu görüyor");
await cu.locator(".lv-ret-obj summary").click();
await cu.fill(".lv-ret-obj textarea", "Yalnızca bir kez yaktım, kesinti fazla geldi.");
await cu.click(".lv-ret-obj button.btn"); await cu.waitForSelector("text=Yanıt bekleniyor", { timeout: 15000 });
ok(true, "itiraz gönderildi");
await cu.screenshot({ path: `${OUT}/iade-musteri-sonuc.png`, fullPage: true });

await ad.goto(B + "/admin/kargo/iadeler?durum=itiraz"); ok(await ad.locator("tr", { hasText: RET }).count() === 1, "itirazlar sekmesinde");
await ad.locator("tr", { hasText: RET }).locator("a", { hasText: "Aç" }).click(); await ad.waitForURL(/\/admin\/kargo\/iadeler\/c/);
await ad.fill("form textarea[name=text]", "İnceledik; kesintiyi 100 TL'ye düşürüyoruz.");
await sub(ad, ad.locator("button", { hasText: "Yanıtla" }));
await cu.reload(); ok(await cu.locator("text=Yanıtımız").count() === 1, "müşteri yanıtı görüyor");

await cu.goto(B + "/hesabim/iadeler"); ok(await cu.locator(".lv-ret-row", { hasText: RET }).count() === 1, "İade ve değişimlerim listesinde");
for (const w of [390, 768]) {
  await cu.setViewportSize({ width: w, height: 844 });
  for (const u of [`/hesabim/iadeler/${RET}`, "/hesabim/iadeler"]) { await cu.goto(B + u); const o = await cu.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(o <= 0, `${w}px ${u} taşma yok (${o})`); }
}
await cu.screenshot({ path: `${OUT}/iade-musteri-mobil.png`, fullPage: true });
console.log("hatalar", errs); await b.close(); if (fail || errs.length) process.exit(1);
