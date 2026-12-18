// Vitrin: ana görsel yazıları panelden değişir, etiket gizlenebilir.
import { chromium } from "playwright-core";
const B = "http://localhost:3000";
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome" });
const p = await b.newPage();
await p.goto(B + "/admin/giris"); await p.fill("input[name=email]", "admin@lavionne.test"); await p.fill("input[name=password]", "Lavionne-dev-2026"); await Promise.all([p.waitForURL((u) => !u.pathname.startsWith("/admin/giris"), { timeout: 20000 }).catch(() => {}), p.click("button[type=submit], form button")]);
const save = async (tag, show) => { await p.goto(B + "/admin/vitrin"); await p.fill("input[name=heroTag]", tag); await p.setChecked("input[name=heroTagShow]", show); await p.click("form:has(input[name=heroTag]) button.primary"); await p.waitForTimeout(1500); };
await save("02 / Işığın dokusu", true);
let h = await (await fetch(B + "/")).text(); const a = h.includes("02 / Işığın dokusu");
await save("01 / Yumuşak formlar", false);
h = await (await fetch(B + "/")).text(); const c = !h.includes("photo-tag");
await save("01 / Yumuşak formlar", true);
h = await (await fetch(B + "/")).text(); const d = h.includes("01 / Yumuşak formlar");
await save("01 / Yumuşak formlar", false);
console.log({ degisti: a, gizlendi: c, geriGeldi: d }); await b.close(); if (!(a && c && d)) process.exit(1);
