import { chromium } from 'playwright-core';
const B = process.env.BASE_URL ?? 'http://localhost:3000';
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args:['--no-sandbox'] });
const p = await b.newPage({ viewport:{width:1280,height:900} });
const errs=[]; p.on('pageerror', e=>errs.push(e.message)); p.on('console', m=>{ if(m.type()==='error') errs.push(m.text().slice(0,160)); });
await p.goto(B+'/admin/giris');
await p.fill('input[name=email]','admin@lavionne.test'); await p.fill('input[name=password]','Lavionne-dev-2026');
await Promise.all([p.waitForURL(u=>!u.pathname.startsWith('/admin/giris')), p.click('form button')]);
const stat = async (l) => (await p.locator('.x-kpi', {hasText:l}).first().innerText()).replace(/\n/g,' ');
for (const k of ['bugun','dun','7','30','bu-ay','gecen-ay','90','bu-yil','365']) {
  await p.goto(B+`/admin?donem=${k}&test=1`, {waitUntil:'networkidle'});
  console.log(k, '|', (await p.locator('p.muted', {hasText:'Gösterilen dönem'}).innerText()), '|', await stat('Ödenen sipariş'), '| seçili:', (await p.locator('.x-chips a.on').innerText()).trim());
}
await p.goto(B+'/admin?donem=bugun', {waitUntil:'networkidle'});
await p.click('.x-custom summary'); await p.fill('input[name=bas]', '2026-12-01'); await p.fill('input[name=bit]', '2026-12-12');
await Promise.all([p.waitForURL(/bas=/), p.click('button:has-text("Uygula")')]);
console.log('özel:', await p.locator('p.muted', {hasText:'Gösterilen dönem'}).innerText(), '|', await stat('Ödenen sipariş'), '|', p.url().split('?')[1]);
await p.click('text=Test siparişlerini dahil et'); await p.waitForLoadState('networkidle');
console.log('test dahil (aralık korunuyor):', p.url().split('?')[1], '|', await stat('Ödenen sipariş'));
await p.setViewportSize({width:390,height:844}); await p.reload({waitUntil:'networkidle'});
console.log('390 taşma:', await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth));
await p.screenshot({path:'test-results/genel-bakis-mobil.png', fullPage:true});
console.log('yapılacaklar:', (await p.locator('.x-todo').allInnerTexts()).map(t=>t.replace(/\n/g,' ')).join(' | '));
console.log('grafik noktası:', await p.locator('.x-hit').count(), '| ürün:', await p.locator('.x-products li').count(), '| kanal:', await p.locator('.x-list li').count());
await p.setViewportSize({width:1280,height:900}); await p.reload({waitUntil:'networkidle'}); await p.screenshot({path:'test-results/genel-bakis.png', fullPage:true});
await p.goto(B+'/admin/finans', {waitUntil:'networkidle'}); console.log('finans ok');
console.log('konsol hataları:', errs);
await b.close();
