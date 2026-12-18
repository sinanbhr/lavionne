// Arşivdeki boş kategori kalıcı silinir; aktif kategoride "Kalıcı sil" yok.
import { chromium } from "playwright-core";
import { PrismaClient } from "@prisma/client";
const B = "http://localhost:3000";
const db = new PrismaClient();
await db.$executeRawUnsafe(`insert into "Category"(id,name,slug,"sortOrder",active,"archivedAt","isDemo","createdAt","updatedAt") values ('e2esil','E2E Silinecek','e2e-silinecek',99,false,now(),true,now(),now()) on conflict do nothing`);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const p = await b.newPage();
await p.goto(B + "/admin/giris"); await p.fill("input[name=email]", "admin@lavionne.test"); await p.fill("input[name=password]", "Lavionne-dev-2026");
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/admin/giris"), { timeout: 20000 }).catch(() => {}), p.click("button[type=submit], form button")]);
await p.goto(B + "/admin/kategoriler");
const rows = await p.locator("tr", { hasText: "Kalıcı sil" }).count();
await p.click("tr:has-text('E2E Silinecek') >> text=Kalıcı sil");
await p.click("text=Evet, kalıcı sil"); await p.waitForTimeout(1500);
const left = await db.category.count({ where: { id: "e2esil" } });
console.log({ kaliciSilSatir: rows, kaldi: left, mesaj: await p.locator("text=kalıcı olarak silindi").count() });
await b.close(); await db.$disconnect(); if (left !== 0 || rows !== 1) process.exit(1);
