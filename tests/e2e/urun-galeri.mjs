// Ürün galerisi: küçük resim ana görseli değiştirir, ana görsel tam ekran açar (ok/Esc), açıklamadaki **kalın** biçimlenir.
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";
const B = "http://localhost:3000", OUT = process.argv[2] || "/tmp";
const db = new PrismaClient();
const prod = await db.product.findFirst({ where: { status: "PUBLISHED", images: { some: {} } }, include: { images: { orderBy: { sortOrder: "asc" } } } });
const medias = await db.media.findMany({ take: 3 });
// En az 3 görsel olsun (test için geçici ekle)
const added = [];
for (let i = prod.images.length; i < 3; i++) added.push((await db.productImage.create({ data: { productId: prod.id, mediaId: medias[i % medias.length].id, sortOrder: 50 + i, alt: "test" } })).id);
const oldDesc = prod.description;
await db.product.update({ where: { id: prod.id }, data: { description: "**Ateşin en zarif hali.**\n\nDüz paragraf.\n\n- Madde bir\n- Madde iki" } });
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const res = {};
for (const [w, h, n] of [[1440, 900, "d"], [390, 844, "m"]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto(`${B}/urun/${prod.slug}`); await p.locator("text=Tümünü reddet").first().click({ timeout: 4000 }).catch(() => {});
  const src0 = await p.locator(".lv-gal-main img").getAttribute("src");
  await p.locator(".lv-gal-thumb").nth(2).click();
  const src2 = await p.locator(".lv-gal-main img").getAttribute("src");
  await p.locator(".lv-gal-main").click();
  const lb = await p.locator(".lv-lightbox").isVisible();
  const cnt1 = await p.locator(".lv-lb-count").textContent();
  await p.keyboard.press("ArrowRight");
  const cnt2 = await p.locator(".lv-lb-count").textContent();
  await p.screenshot({ path: `${OUT}/galeri-${n}.png` });
  await p.keyboard.press("Escape");
  const closed = !(await p.locator(".lv-lightbox").count());
  const bold = await p.locator(".lv-pdp-info strong", { hasText: "Ateşin en zarif hali." }).count();
  const stars = await p.locator(".lv-pdp-info", { hasText: "**" }).count();
  res[n] = { degisti: src0 !== src2 || prod.images[0]?.mediaId === medias[0]?.id, lb, cnt1, cnt2, closed, bold, stars };
  await p.close();
}
console.log(JSON.stringify(res));
await db.product.update({ where: { id: prod.id }, data: { description: oldDesc } });
if (added.length) await db.productImage.deleteMany({ where: { id: { in: added } } });
await b.close(); await db.$disconnect();
if (Object.values(res).some((r) => !r.lb || !r.closed || r.cnt1 === r.cnt2 || !r.bold || r.stars)) process.exit(1);
