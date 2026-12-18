// Özel gün teması örnekleri (onay için): ana sayfaya tema stili enjekte edip ekran görüntüsü alır.
import { chromium } from "playwright-core";
const OUT = process.argv[2] || "/tmp/tema";
const SVG = (s) => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
const flake = SVG(`<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><g fill='none' stroke='#c9a96a' stroke-width='1' opacity='.55'><path d='M20 12v16M12 20h16M14.5 14.5l11 11M25.5 14.5l-11 11'/><circle cx='86' cy='70' r='1.6' fill='#c9a96a'/><circle cx='60' cy='104' r='1.2' fill='#c9a96a'/><path d='M96 22v8M92 26h8'/></g></svg>`);
const heart = SVG(`<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><g fill='none' stroke='#b4646f' stroke-width='1' opacity='.45'><path d='M30 40c-6-8-18-3-14 6 3 6 14 13 14 13s11-7 14-13c4-9-8-14-14-6z'/><path d='M104 100c-4-5-12-2-9 4 2 4 9 8 9 8s7-4 9-8c3-6-5-9-9-4z'/></g></svg>`);
const leaf = SVG(`<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><g fill='none' stroke='#9a8a6a' stroke-width='1' opacity='.45'><path d='M24 120c20-30 50-48 86-52'/><path d='M44 100c-2-10 4-18 14-20M62 86c0-10 8-16 18-16M82 76c2-8 10-12 18-10'/><circle cx='128' cy='34' r='6'/><circle cx='128' cy='34' r='2' fill='#9a8a6a'/></g></svg>`);
const THEMES = {
  yilbasi: { name: "Yılbaşı", vars: "--dark:#1e2b25;--accent:#a8834a;--paper:#f4f1ea", announce: "YENİ YIL SEÇKİSİ  ·  Tüm siparişlerde ücretsiz yılbaşı hediye paketi  ·  31 Aralık'a kadar", eyebrow: "LAVIONNE / YENİ YIL 2027", tag: "THE WINTER EDIT", ticker: "✦   Ücretsiz yılbaşı hediye paketi", badge: "Yılbaşı seçkisi", pattern: flake, ribbon: "#a8834a" },
  sevgililer: { name: "Sevgililer Günü", vars: "--dark:#3b2026;--accent:#9b3d4a;--paper:#f7f0ed", announce: "SEVGİLİLER GÜNÜ  ·  Siparişinize el yazısı not kartı  ·  14 Şubat'a özel", eyebrow: "LAVIONNE / SEVGİYLE", tag: "THE LOVE EDIT", ticker: "♡   El yazısı not kartı hediye", badge: "Sevgiliye", pattern: heart, ribbon: "#9b3d4a" },
  anneler: { name: "Anneler Günü", vars: "--dark:#3f3a30;--accent:#9a7b5c;--paper:#f6f2ea", announce: "ANNELER GÜNÜ  ·  Kurutulmuş çiçekli özel paketleme  ·  Mayıs'ın ikinci pazarına kadar", eyebrow: "LAVIONNE / ANNEME", tag: "THE MOTHER'S EDIT", ticker: "❀   Çiçekli özel paketleme", badge: "Anneye hediye", pattern: leaf, ribbon: "#9a7b5c" },
};
const css = (t) => `
:root{${t.vars}}
body{background:var(--paper)!important}
.announce{background:var(--dark)!important;letter-spacing:.16em}
.hero-photo{position:relative}
${process.env.SADE ? "" : `.hero-photo::after{content:"";position:absolute;inset:0;background-image:${t.pattern};background-size:260px;opacity:.7;pointer-events:none;mix-blend-mode:normal}
.hero-copy{position:relative}
.hero-copy::before{content:"";position:absolute;inset:0;background-image:${t.pattern};background-size:180px;opacity:.32;pointer-events:none}`}
.hero h1 em,.hero h1 i{color:var(--accent)!important}
.btn{background:var(--dark)!important;border-color:var(--dark)!important}
.photo-tag{border-top:2px solid var(--accent)}
.product-photo{position:relative}
.lv-tema-badge{position:absolute;top:12px;left:12px;background:var(--paper);color:var(--dark);font-size:9px;letter-spacing:.16em;text-transform:uppercase;padding:7px 10px;border-left:2px solid ${t.ribbon};z-index:2}
.ticker span:first-child{color:var(--accent);font-weight:600}
`;
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
for (const [vw, vh, dev] of [[1440, 1500, "masaustu"], [390, 1500, "mobil"]]) {
  for (const key of ["normal", ...Object.keys(THEMES)]) {
    const p = await b.newPage({ viewport: { width: vw, height: vh }, deviceScaleFactor: dev === "mobil" ? 2 : 1 });
    await p.addInitScript(() => { try { localStorage.setItem("lv_consent", "x"); } catch {} });
    await p.goto("http://localhost:3000/");
    await p.evaluate(() => document.querySelectorAll("[role=dialog],.cookiebar,.lv-consent,.consent,.welcome").forEach((e) => e.remove()));
    if (key !== "normal") {
      const t = THEMES[key];
      await p.addStyleTag({ content: css(t) });
      await p.evaluate((t) => {
        const a = document.querySelector(".announce"); if (a) a.textContent = t.announce;
        const e = document.querySelector(".hero .eyebrow"); if (e) e.textContent = t.eyebrow;
        const g = document.querySelector(".photo-tag span, .photo-tag"); if (g && g.firstChild) g.firstChild.textContent = t.tag;
        const k = document.querySelector(".ticker span"); if (k) k.textContent = t.ticker;
        document.querySelectorAll(".product-photo").forEach((ph, i) => { if (i < 2) { const s = document.createElement("span"); s.className = "lv-tema-badge"; s.textContent = t.badge; ph.appendChild(s); } });
      }, t);
    }
    await p.addStyleTag({ content: ".v6-cookie{display:none!important}" });
    await p.waitForTimeout(400);
    await p.screenshot({ path: `${OUT}/${key}-${dev}.png`, clip: { x: 0, y: 0, width: vw, height: dev === "mobil" ? 1300 : 900 } });
    if (dev === "masaustu") await p.locator(".section:has(.products)").first().screenshot({ path: `${OUT}/${key}-urunler.png` });
    await p.close();
  }
}
await b.close();
