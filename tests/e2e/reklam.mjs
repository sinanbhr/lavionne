import { chromium } from 'playwright-core';
const B='http://localhost:3100';
const b = await chromium.launch({ executablePath:'/usr/bin/google-chrome', args:['--no-sandbox'] });
const p = await b.newPage({ viewport:{width:1440,height:1000} });
const errs=[]; p.on('console', m=>{ if(m.type()==='error') errs.push(m.text().slice(0,200))}); p.on('pageerror', e=>errs.push(e.message));
// 1) Mağaza: UTM + gclid ile giriş, rıza öncesi çerez yok, rızadan sonra var
await p.goto(B+'/urunler?utm_source=google&utm_medium=cpc&utm_campaign=kis&gclid=Cj0E2E', {waitUntil:'networkidle'});
let ck = (await p.context().cookies()).find(c=>c.name==='lv_kaynak');
console.log('rıza öncesi çerez:', !!ck);
await p.getByRole('button', {name:'Tümünü kabul et'}).click();
await p.waitForTimeout(500);
ck = (await p.context().cookies()).find(c=>c.name==='lv_kaynak');
console.log('rıza sonrası:', ck ? decodeURIComponent(ck.value) : 'YOK');
// doğrudan dönüş kaynağın üzerine yazmaz
await p.goto(B+'/', {waitUntil:'networkidle'});
console.log('doğrudan dönüş sonrası korunuyor:', (await p.context().cookies()).find(c=>c.name==='lv_kaynak')?.value === ck?.value);
// reddeden kullanıcı
const ctx2 = await b.newContext(); const p2 = await ctx2.newPage();
await p2.goto(B+'/urunler?utm_source=google&gclid=X', {waitUntil:'networkidle'});
await p2.getByRole('button', {name:'Tümünü reddet'}).click(); await p2.waitForTimeout(400);
console.log('reddedince çerez:', !!(await ctx2.cookies()).find(c=>c.name==='lv_kaynak'));
// 2) Yönetim: reklam ekranı + harcama ekle/sil
await p.goto(B+'/admin/giris');
await p.fill('input[name=email]','admin@lavionne.test'); await p.fill('input[name=password]','Lavionne-dev-2026');
await Promise.all([p.waitForURL(u=>!u.pathname.startsWith('/admin/giris')), p.click('form button')]);
errs.length=0;
await p.goto(B+'/admin/reklam', {waitUntil:'networkidle'});
await p.fill('input[name=amount]','1250,50'); await p.fill('input[name=campaign]','E2E kampanya');
await Promise.all([p.waitForURL(/ok=/), p.click('text=Harcama ekle')]);
console.log('ekle:', await p.locator('.admin-flash').first().textContent());
console.log('tabloda:', await p.locator('td', {hasText:'E2E kampanya'}).count(), 'harcama kartı:', await p.locator('.stat', {hasText:'Reklam harcaması'}).textContent().catch(()=>'?'));
await p.screenshot({path:'test-results/admin-reklam-dolu.png', fullPage:true});
const del = p.locator('tr', {hasText:'E2E kampanya'}).locator('button', {hasText:'Sil'});
await Promise.all([p.waitForURL(u=>decodeURIComponent(u.search).includes('silindi')), del.click()]);
console.log('sil:', await p.locator('.admin-flash').first().textContent(), 'kalan:', await p.locator('td', {hasText:'E2E kampanya'}).count());
await p.goto(B+'/admin/reklam?bas=2026-12-01&bit=2026-12-11', {waitUntil:'networkidle'}); console.log('özel aralık ok');
const r = await p.request.get(B+'/admin/export/ads-donusumleri'); console.log('csv', r.status(), (await r.text()).split('\r\n')[0]);
const t = await p.request.get(B+'/api/ads/donusumler?anahtar=x'); console.log('token kapalı', t.status());
// SEO: hatalı Ads kimliği reddedilir
await p.goto(B+'/admin/seo'); await p.fill('input[name=adsId]','yanlis');
await Promise.all([p.waitForURL(/hata=|ok=/), p.locator('form', {has: p.locator('input[name=adsId]')}).locator('button').last().click()]);
console.log('seo hatalı:', decodeURIComponent(p.url().split('hata=')[1]??'OK?'));
console.log('errors', JSON.stringify(errs));
await b.close();
