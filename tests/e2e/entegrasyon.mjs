import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
import net from 'node:net';
const B='http://localhost:3100';
const clean = () => execSync(`psql "${process.env.DATABASE_URL ?? 'postgresql://lavionne:lavionne@localhost:5432/lavionne_dev'}" -q -c "delete from \\"Setting\\" where key='integrations_enc'"`);
clean();
// Yerel sahte SMTP: STARTTLS sunmaz → uygulama şifresiz bağlantıyı reddetmeli
const srv = net.createServer(s=>{ s.write('220 sahte ESMTP\r\n'); s.on('data',d=>{ const l=d.toString(); if(/^EHLO/i.test(l)) s.write('250-sahte\r\n250 AUTH PLAIN LOGIN\r\n'); else if(/^QUIT/i.test(l)) { s.write('221 bye\r\n'); s.end(); } else s.write('250 ok\r\n'); }); }).listen(2525);
const b = await chromium.launch({ executablePath:'/usr/bin/google-chrome', args:['--no-sandbox'] });
const p = await b.newPage({ viewport:{width:1440,height:1000} });
const errs=[]; p.on('console', m=>{ if(m.type()==='error') errs.push(m.text().slice(0,200))}); p.on('pageerror', e=>errs.push(e.message));
await p.goto(B+'/admin/giris');
await p.fill('input[name=email]','admin@lavionne.test'); await p.fill('input[name=password]','Lavionne-dev-2026');
await Promise.all([p.waitForURL(u=>!u.pathname.startsWith('/admin/giris')), p.click('form button')]);
await p.goto(B+'/admin/yetkiler', {waitUntil:'networkidle'});
console.log('yetkiler butonu:', await p.locator('a', {hasText:'Bilgileri gir / düzenle'}).count());
await p.click('a:has-text("Bilgileri gir / düzenle")'); await p.waitForURL(/entegrasyonlar/);
const smtp = p.locator('#smtp form').first();
const flash = async () => (await p.locator('.admin-flash').first().textContent()).trim();
const save = async (form) => { const u=p.url(); await Promise.all([p.waitForURL(x=>x.toString()!==u), form.locator('button.primary').click()]); return flash(); };
// geçersiz sunucu adı reddedilir
await smtp.locator('input[name=SMTP_HOST]').fill('yanlış sunucu');
console.log('geçersiz host:', await save(smtp));
await smtp.locator('input[name=SMTP_HOST]').fill('localhost.test');
await smtp.locator('select[name=SMTP_PORT]').selectOption('587');
await smtp.locator('input[name=SMTP_USER]').fill('info@lavionne.com');
await smtp.locator('input[name=SMTP_PASSWORD]').fill('E2E-Gizli-Parola-998877');
await smtp.locator('input[name=MAIL_FROM]').fill('LA VIONNE <info@lavionne.com>');
console.log('kaydet:', await save(p.locator('#smtp form').first()));
const html = await p.content();
console.log('parola sayfada yok:', !html.includes('E2E-Gizli-Parola'), '| maske:', await p.locator('#smtp input[name=SMTP_PASSWORD]').getAttribute('placeholder'));
console.log('durum:', await p.locator('#smtp .pill').first().textContent());
// boş parola alanı ile kaydet → parola korunur
console.log('tekrar kaydet:', await save(p.locator('#smtp form').first()));
// SMTP testi: sunucu yok → anlaşılır hata
let u=p.url(); await p.fill('#smtp input[name=to]','test@lavionne.test'); await Promise.all([p.waitForURL(x=>x.toString()!==u), p.click('text=Test e-postası gönder')]);
console.log('test (ulaşılamaz):', await flash());
// PayTR: canlı mod onaysız reddedilir
const pt = p.locator('#paytr form').first();
await pt.locator('input[name=PAYTR_MERCHANT_ID]').fill('123456');
await pt.locator('input[name=PAYTR_MERCHANT_KEY]').fill('anahtar-e2e'); await pt.locator('input[name=PAYTR_MERCHANT_SALT]').fill('tuz-e2e');
await pt.locator('select[name=PAYTR_TEST_MODE]').selectOption('0');
console.log('canlı onaysız:', await save(pt));
const pt2 = p.locator('#paytr form').first();
await pt2.locator('input[name=PAYTR_MERCHANT_ID]').fill('123456'); await pt2.locator('input[name=PAYTR_MERCHANT_KEY]').fill('anahtar-e2e'); await pt2.locator('input[name=PAYTR_MERCHANT_SALT]').fill('tuz-e2e');
console.log('paytr test modu:', await save(pt2), '|', await p.locator('#paytr .pill').first().textContent());
// Ads anahtar üret → bağlantı çalışır
u=p.url(); await Promise.all([p.waitForURL(x=>x.toString()!==u), p.locator('#ads button', {hasText:'Yeni anahtar üret'}).click()]);
const link = (await p.locator('#ads code').textContent()).trim();
const r = await p.request.get(link.replace(/^https?:\/\/[^/]+/, B)); console.log('ads üret:', await flash(), '| bağlantı', r.status());
// genel ayarlar tablosu panel değerlerini görüyor
await p.goto(B+'/admin/yetkiler', {waitUntil:'networkidle'});
for (const n of ['PayTR','SMTP e-posta','Google Ads çevrimdışı dönüşüm dosyası']) console.log(n, await p.locator('tr', {hasText:n}).locator('.pill').textContent());
// denetim kaydı: değer değil, yalnızca alan adı
const al = await p.locator('tr', {hasText:'integration.update'}).count(); console.log('denetim kaydı:', al, 'parola kayıtta yok:', !(await p.content()).includes('E2E-Gizli'));
// mobil taşma
await p.setViewportSize({width:390,height:900}); await p.goto(B+'/admin/yetkiler/entegrasyonlar', {waitUntil:'networkidle'});
console.log('390 taşma:', await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth));
await p.screenshot({path:'test-results/admin-entegrasyon-mobil.png'});
await p.setViewportSize({width:1440,height:1000}); await p.goto(B+'/admin/yetkiler/entegrasyonlar', {waitUntil:'networkidle'});
await p.screenshot({path:'test-results/admin-entegrasyon.png', fullPage:true});
console.log('konsol hataları:', errs);
await b.close(); srv.close();
// Temizlik: deneme bilgileri silinir (yerel ödeme akışı test sağlayıcıya döner)
clean(); console.log('temizlendi');
