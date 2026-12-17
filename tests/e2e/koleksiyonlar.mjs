// Ana sayfa "Koleksiyonları keşfet": tek sıra; masaüstü hepsi yan yana, tablet 3'lü, mobil kaydırmalı.
// Uzun kategori adı numarayla çakışmamalı, sayfa yatay taşmamalı.
import { chromium } from "playwright-core";
const B = "http://localhost:3000", OUT = process.argv[2] || "/tmp";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
let fail = 0;
for (const [w, h, n] of [[1440, 900, "d"], [1280, 800, "l"], [820, 1180, "t"], [390, 844, "m"], [320, 640, "xs"]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto(B + "/"); await p.locator("text=Tümünü reddet").first().click({ timeout: 4000 }).catch(() => {});
  const s = p.locator("#koleksiyonlar"); await s.scrollIntoViewIfNeeded(); await p.waitForTimeout(600);
  // En uzun ad senaryosu: ilk karta uzun bir ad yaz
  await p.evaluate(() => { const h = document.querySelector("#koleksiyonlar .collection h3"); if (h) h.textContent = "Kişiye Özel Hediye Setleri"; });
  const r = await p.evaluate(() => {
    const cards = [...document.querySelectorAll("#koleksiyonlar .collection")];
    const overlap = cards.filter((c) => { const a = c.querySelector("h3").getBoundingClientRect(), i = c.querySelector(".index").getBoundingClientRect(); return a.right > i.left + 0.5 && a.bottom > i.top && i.bottom > a.top; }).length;
    const tops = new Set(cards.map((c) => Math.round(c.getBoundingClientRect().top)));
    return { kart: cards.length, satir: tops.size, overlap, tasma: document.documentElement.scrollWidth - innerWidth };
  });
  console.log(n, JSON.stringify(r));
  if (r.overlap || r.tasma > 0 || ((n === "d" || n === "l" || n === "m" || n === "xs") && r.satir !== 1)) fail++;
  await s.screenshot({ path: `${OUT}/koleksiyon-${n}.png` }); await p.close();
}
await b.close();
if (fail) { console.error("HATA", fail); process.exit(1); }
console.log("OK");
