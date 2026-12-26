import { chromium } from 'playwright-core';
const B = process.env.BASE_URL ?? 'http://localhost:3000';
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args:['--no-sandbox'] });
const p = await b.newPage({ viewport:{width:1440,height:1000} });
const errs=[]; p.on('console', m=>{ if(m.type()==='error') errs.push(m.text().slice(0,200))}); p.on('pageerror', e=>errs.push(e.message));
await p.goto(B+'/admin/giris');
await p.fill('input[name=email]',process.env.E2E_ADMIN_EMAIL ?? 'admin@lavionne.test'); await p.fill('input[name=password]',process.env.E2E_ADMIN_PASSWORD ?? 'Lavionne-dev-2026');
await Promise.all([p.waitForURL(u=>!u.pathname.startsWith('/admin/giris'), {timeout:20000}).catch(()=>{}), p.click('button[type=submit], form button')]);
console.log('after login', p.url());
const mods = ['', 'siparisler','urunler','urunler/yeni','kategoriler','vitrin','yorumlar','kargo','musteriler','kuponlar','sadakat','personel','blog','bulten','seo','finans','yetkiler','iletisim','popup','marka','reklam'];
for (const m of mods) {
  errs.length = 0;
  const r = await p.goto(`${B}/admin/${m}`, {waitUntil:'networkidle'});
  const h2 = await p.locator('h2').first().textContent().catch(()=> 'NO H2');
  const ov = await p.evaluate(()=>document.documentElement.scrollWidth - window.innerWidth);
  console.log(m||'genel', r.status(), p.url().replace(B,''), JSON.stringify(h2), 'ov', ov, errs.length? 'ERR '+JSON.stringify(errs.slice(0,3)):'');
  if (['','urunler','seo','yetkiler','iletisim','reklam'].includes(m)) await p.screenshot({path:`test-results/admin-${m||'genel'}.png`, fullPage:false});
}
await b.close();
