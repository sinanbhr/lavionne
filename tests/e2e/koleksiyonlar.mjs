// Ana sayfa "Koleksiyonları keşfet": tüm üst kategoriler görünür, fotoğraflar kırpılmaz, taşma yok.
import { chromium } from "playwright-core";
const B = "http://localhost:3000", OUT = process.argv[2] || "/tmp";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
for (const [w, h, n] of [[1440, 900, "d"], [390, 844, "m"]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto(B + "/"); if (await p.locator("text=Tümünü reddet").count()) await p.click("text=Tümünü reddet");
  const s = p.locator("#koleksiyonlar"); await s.scrollIntoViewIfNeeded(); await p.waitForTimeout(800);
  console.log(n, "kart", await s.locator(".collection").count(), "taşma", await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  await s.screenshot({ path: `${OUT}/koleksiyon-${n}.png` }); await p.close();
}
await b.close();
