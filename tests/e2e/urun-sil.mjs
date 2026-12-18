// Arşiv sekmesi: onay kutusu olmadan silmez; onayla siparişsiz arşiv ürünü kalıcı siler (varyant, görsel dahil).
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";
const B = "http://localhost:3000";
const db = new PrismaClient();
const p0 = await db.product.create({ data: { name: "E2E Silinecek Ürün", slug: "e2e-silinecek-urun-" + Date.now(), status: "ARCHIVED", archivedAt: new Date(), isDemo: true,
  variants: { create: [{ name: "Standart", sku: "E2E-SIL-" + Date.now(), priceKurus: 1000, stock: 3 }] } } });
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const p = await b.newPage();
await p.goto(B + "/admin/giris"); await p.fill("input[name=email]", "admin@lavionne.test"); await p.fill("input[name=password]", "Lavionne-dev-2026");
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/admin/giris"), { timeout: 20000 }).catch(() => {}), p.click("button[type=submit], form button")]);
await p.goto(B + "/admin/urunler?sekme=arsiv");
await p.check(`input[name=ids][value="${p0.id}"]`);
await p.click("button[name=op][value=delete]"); await p.waitForTimeout(1200);
const afterNoConfirm = await db.product.count({ where: { id: p0.id } });
await p.goto(B + "/admin/urunler?sekme=arsiv");
await p.check(`input[name=ids][value="${p0.id}"]`); await p.check("input[name=silOnay]");
await p.click("button[name=op][value=delete]"); await p.waitForTimeout(1500);
const after = await db.product.count({ where: { id: p0.id } });
const variants = await db.productVariant.count({ where: { productId: p0.id } });
const msg = await p.locator("text=kalıcı olarak silindi").count();
console.log({ onaysizKaldi: afterNoConfirm, silindi: after === 0, varyantKaldi: variants, mesaj: msg });
await b.close(); await db.$disconnect();
if (afterNoConfirm !== 1 || after !== 0 || variants !== 0) process.exit(1);
