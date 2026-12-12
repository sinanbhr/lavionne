import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
const B = process.env.BASE_URL ?? 'http://localhost:3000';
const DB = (process.env.DATABASE_URL ?? 'postgresql://lavionne:lavionne@localhost:5432/lavionne_dev').split('?')[0];
const sql = (q) => execSync(`psql "${DB}" -At -c "${q.replace(/"/g,'\\"')}"`).toString().trim();
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args:['--no-sandbox'] });
const p = await b.newPage({ viewport:{width:1280,height:900} });
const errs=[]; p.on('pageerror', e=>errs.push(e.message)); p.on('console', m=>{ if(m.type()==='error') errs.push(m.text().slice(0,160)); });
await p.goto(B+'/admin/giris');
await p.fill('input[name=email]','admin@lavionne.test'); await p.fill('input[name=password]','Lavionne-dev-2026');
await Promise.all([p.waitForURL(u=>!u.pathname.startsWith('/admin/giris')), p.click('form button')]);
// 1) Görsel e-posta önizlemeleri
for (const k of ['verify','order','payment_success','shipping','delivered','admin_new_order','refund','marketing']) {
  const r = await p.goto(B+`/admin/iletisim-onizleme?anahtar=${k}`, {waitUntil:'networkidle'});
  const t = await p.textContent('body');
  const broken = await p.evaluate(()=>[...document.images].filter(i=>!i.complete||i.naturalWidth===0).map(i=>i.src));
  console.log(k, r.status(), '| başlık:', (await p.textContent('h1')).trim(), '| {{ kalmadı:', !t.includes('{{'), '| kırık görsel:', broken.length);
  await p.screenshot({path:`test-results/eposta-${k}.png`, fullPage:true});
}
await p.setViewportSize({width:390,height:844});
await p.goto(B+'/admin/iletisim-onizleme?anahtar=order', {waitUntil:'networkidle'});
console.log('mobil taşma:', await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth));
await p.screenshot({path:'test-results/eposta-order-mobil.png', fullPage:true});
await p.setViewportSize({width:1280,height:900});
// anonim önizleme kapalı
const anon = await (await b.newContext()).request.get(B+'/admin/iletisim-onizleme?anahtar=verify'); console.log('anonim önizleme', anon.status());
// 2) Kargo etiketi: listeden toplu + sipariş sayfasından tekli
const ids = sql(`select id from "Order" order by "placedAt" desc limit 2`).split('\n');
await p.goto(B+'/admin/siparisler?sekme=tumu', {waitUntil:'networkidle'});
console.log('liste butonu:', await p.locator('button', {hasText:'Seçilenlerin kargo etiketi'}).count());
for (const id of ids) await p.check(`input[name=ids][value="${id}"]`).catch(()=>{});
const [pop] = await Promise.all([p.waitForEvent('popup'), p.click('text=Seçilenlerin kargo etiketi')]);
await pop.waitForLoadState('networkidle');
console.log('toplu etiket sayısı:', await pop.locator('.lv-label').count(), '| barkod:', await pop.locator('.lv-label .bc svg').count(), '| QR:', await pop.locator('.lv-label .bottom svg').count());
console.log('ALICI ilk:', (await pop.locator('.lv-label .to').first().innerText()).replace(/\n/g,' | '));
await pop.screenshot({path:'test-results/kargo-etiketi.png', fullPage:true});
await pop.emulateMedia({media:'print'}); await pop.pdf({path:'test-results/kargo-etiketi.pdf', preferCSSPageSize:true});
const pdfPages = execSync('python3 -c "import re,sys;d=open(\'test-results/kargo-etiketi.pdf\',\'rb\').read();print(len(re.findall(rb\'/Type\\s*/Page[^s]\',d)), re.search(rb\'/MediaBox\\s*\\[([^\\]]+)\\]\',d).group(1).decode())"').toString().trim();
console.log('PDF sayfa ve boyut (pt):', pdfPages);
await pop.goto(pop.url().replace('boyut=termal','boyut=a4').replace(/\?/, '?boyut=a4&'), {waitUntil:'networkidle'});
await pop.emulateMedia({media:'screen'}); await pop.screenshot({path:'test-results/kargo-etiketi-a4.png', fullPage:true});
await p.goto(B+`/admin/siparisler/${ids[0]}`, {waitUntil:'networkidle'});
console.log('sipariş sayfasında etiket bağlantısı:', await p.locator('a', {hasText:'Kargo etiketi'}).count());
console.log('denetim kaydı:', sql(`select count(*) from "AuditLog" where action='order.print_label'`) > 0);
console.log('konsol hataları:', errs);
await b.close();
