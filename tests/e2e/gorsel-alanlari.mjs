import { chromium } from "playwright-core";
// Kullanım: BLOG=<id> URUN=<id> KAT=<id> node tests/e2e/gorsel-alanlari.mjs
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const pages = { popup: "/admin/popup", blog: "/admin/blog/" + process.env.BLOG, urun: "/admin/urunler/" + process.env.URUN, kategori: "/admin/kategoriler?duzenle=" + process.env.KAT + "#form" };
for (const [w, h, dev] of [[1440, 1000, "masaustu"], [390, 844, "mobil"]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto("http://localhost:3000/admin/giris");
  await p.fill("input[name=email]", "admin@lavionne.test"); await p.fill("input[name=password]", "Lavionne-dev-2026");
  await p.click("form button"); await p.waitForURL((u) => !u.pathname.startsWith("/admin/giris"));
  for (const [n, url] of Object.entries(pages)) {
    await p.goto("http://localhost:3000" + url);
    const r = await p.evaluate(() => {
      const f = document.querySelector(".lv-imgfield"); if (!f) return { missing: true };
      const row = f.closest(".row2,.row3"); const inputs = row ? [...row.querySelectorAll("input:not([type=file])")].map((i) => Math.round(i.getBoundingClientRect().height)) : [];
      return { inputs, ov: document.documentElement.scrollWidth - innerWidth };
    });
    console.log(dev, n, JSON.stringify(r));
    if (r.missing || r.ov > 0 || r.inputs.some((x) => x > 50)) process.exitCode = 1;
    if (n === "popup") await p.locator("form.vform").first().screenshot({ path: "/mnt/project-files/lavionne/popup-" + dev + ".png" });
  }
}
await b.close();
