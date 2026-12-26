import { chromium } from "playwright-core";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
for (const [w,h,n] of [[1440,1000,"masaustu"],[390,844,"mobil"]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } });
  await p.goto("http://localhost:3000/admin/giris");
  await p.fill("input[name=email]", "admin@lavionne.test"); await p.fill("input[name=password]", "Lavionne-dev-2026");
  await p.click("form button"); await p.waitForURL(u => !u.pathname.startsWith("/admin/giris"));
  await p.goto("http://localhost:3000/admin/marka");
  const r = await p.evaluate(() => ({ slots: [...document.querySelectorAll(".lv-brand-slot")].map(s => ({ lh: s.querySelector("b").getBoundingClientRect().height, h: s.getBoundingClientRect().height })), ov: document.documentElement.scrollWidth - innerWidth }));
  console.log(n, JSON.stringify(r));
  await p.locator(".lv-brand-slots").screenshot({ path: `/mnt/project-files/lavionne/marka-${n}.png` });
}
await b.close();
