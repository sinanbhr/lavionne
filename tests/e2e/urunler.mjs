// Ürünler ve stok ekranı E2E. Gereken: çalışan sunucu, DATABASE_URL (psql), yönetici hesabı, geliştirme demo kataloğu.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
const B = process.env.BASE_URL ?? 'http://localhost:3100';
const DB = (process.env.DATABASE_URL ?? '').split('?')[0];
const sql = (q) => execSync(`psql "${DB}" -tAc ${JSON.stringify(q)}`).toString().trim();
const log = (...a) => console.log('•', ...a);
const msg = (p) => decodeURIComponent((p.url().split(/[?&](?:ok|hata)=/)[1] ?? '').split('&')[0]);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
const p = await b.newPage({ viewport: { width: 1440, height: 1000 } });
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); }); p.on('pageerror', (e) => errs.push(e.message));
await p.goto(B + '/admin/giris');
await p.fill('input[name=email]', process.env.E2E_ADMIN_EMAIL ?? 'admin@lavionne.test'); await p.fill('input[name=password]', process.env.E2E_ADMIN_PASSWORD ?? 'Lavionne-dev-2026');
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/admin/giris')), p.click('form button')]);
const submit = async (fn) => { const before = p.url(); await Promise.all([p.waitForURL((u) => u.href !== before && /[?&](ok|hata)=/.test(u.search)), fn()]); return msg(p); };

await p.goto(B + '/admin/urunler', { waitUntil: 'networkidle' });
log('sekmeler', (await p.locator('.lv-tabs a').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim()).join(' | '));
log('satır', await p.locator('.lv-ordtable tbody tr').count());

// Hızlı stok
const [pid, vid, sku] = sql(`select p.id||'|'||v.id||'|'||v.sku from "Product" p join "ProductVariant" v on v."productId"=p.id where p.status<>'ARCHIVED' and (select count(*) from "ProductVariant" x where x."productId"=p.id)=1 order by p."updatedAt" desc limit 1`).split('|');
const s0 = +sql(`select stock from "ProductVariant" where id='${vid}'`);
const row = p.locator('tr', { has: p.locator(`input[name=variantId][value="${vid}"]`) });
await row.locator('input[name=delta]').fill('5');
log('hızlı stok', await submit(() => row.locator('button', { hasText: 'Ekle' }).click()), `${s0} → ${sql(`select stock from "ProductVariant" where id='${vid}'`)}`, 'hareket', sql(`select reason from "StockMovement" where "variantId"='${vid}' order by "createdAt" desc limit 1`));

// Toplu öne çıkar / kaldır
const ids = sql(`select id from "Product" where status<>'ARCHIVED' order by "updatedAt" desc limit 2`).split('\n');
await p.goto(B + '/admin/urunler', { waitUntil: 'networkidle' });
for (const id of ids) await p.check(`input[name=ids][value="${id}"]`);
log('toplu öne çıkar', await submit(() => p.click('button[value=feature]')), sql(`select string_agg(featured::text, ',') from "Product" where id in ('${ids.join("','")}')`));

// Yeni ürün (görselsiz) → toplu yayınla atlanmalı
await p.goto(B + '/admin/urunler/yeni');
const newSku = 'E2E-' + Date.now().toString(36).toUpperCase();
await p.fill('input[name=name]', 'E2E Test Vazo'); await p.fill('input[name=sku]', newSku); await p.fill('input[name=price]', '450'); await p.fill('input[name=stock]', '3');
await Promise.all([p.waitForURL(/\/admin\/urunler\/[a-z0-9]+\?ok=/), p.click('main form button.btn')]);
const newId = p.url().split('/admin/urunler/')[1].split('?')[0];
log('yeni ürün', msg(p));
log('kontrol listesi eksikleri', await p.locator('.lv-check li.no').count(), JSON.stringify(await p.locator('.lv-check li.no').first().textContent()));
await p.goto(B + '/admin/urunler?sekme=taslak', { waitUntil: 'networkidle' });
await p.check(`input[name=ids][value="${newId}"]`);
log('görselsiz toplu yayın', await submit(() => p.click('button[value=publish]')), '→', sql(`select status from "Product" where id='${newId}'`));

// Düzenleme: sağ sütundaki yayın alanları ana forma bağlı
await p.goto(B + `/admin/urunler/${newId}`, { waitUntil: 'networkidle' });
await p.locator('select[name=status]').selectOption('SCHEDULED');
log('zamanlanmış tarihsiz', await submit(() => p.locator('.lv-ordgrid > div:nth-child(2) button.btn').click()));
await p.goto(B + `/admin/urunler/${newId}`, { waitUntil: 'networkidle' });
await p.fill('input[name=seoTitle]', 'E2E vazo SEO başlığı'); await p.check('input[name=featured]');
log('sağ sütun kaydet', await submit(() => p.locator('.lv-ordgrid > div:nth-child(2) button.btn').click()), sql(`select "seoTitle"||' / featured='||featured from "Product" where id='${newId}'`));

// Kopyala
log('kopyala', await submit(() => p.click('button:text("Kopyala")')), '→', sql(`select name||' '||status||' stok='||(select sum(stock) from "ProductVariant" where "productId"=p.id) from "Product" p where name like 'E2E Test Vazo (kopya)%' order by "createdAt" desc limit 1`));

// Toplu stok: sayım + hatalı SKU (hiçbir şey değişmemeli)
await p.goto(B + '/admin/urunler/stok', { waitUntil: 'networkidle' });
await p.locator('select[name=mode]').selectOption('say'); await p.fill('textarea[name=lines]', `${newSku} 11\n${sku} 7`); await p.fill('input[name=reason]', 'E2E sayım');
log('sayım', await submit(() => p.click('button:text("Stokları güncelle")')), sql(`select string_agg(sku||'='||stock, ' ') from "ProductVariant" where sku in ('${newSku}','${sku}')`));
await p.goto(B + '/admin/urunler/stok', { waitUntil: 'networkidle' });
await p.fill('textarea[name=lines]', `${newSku} 5\nYOK-SKU-999 3`);
log('hatalı SKU', await submit(() => p.click('button:text("Stokları güncelle")')), '→ stok', sql(`select stock from "ProductVariant" where sku='${newSku}'`));
log('hareket listesi satır', await p.locator('table.vtable').last().locator('tbody tr').count(), 'kritik tablo', await p.locator('table.vtable').first().locator('tbody tr').count());

// Sıralama ve sekmeler
for (const u of ['/admin/urunler?sirala=stok', '/admin/urunler?sirala=satis', '/admin/urunler?sekme=kritik', '/admin/urunler?sekme=tukendi', '/admin/urunler?sekme=arsiv']) {
  const r = await p.goto(B + u, { waitUntil: 'networkidle' }); log(u, r.status(), 'satır', await p.locator('.lv-ordtable tbody tr').count());
}
await p.goto(B + '/admin/urunler', { waitUntil: 'networkidle' }); await p.screenshot({ path: 'test-results/urunler-liste.png' });
await p.goto(B + `/admin/urunler/${pid}`, { waitUntil: 'networkidle' }); await p.screenshot({ path: 'test-results/urun-duzenle.png', fullPage: true });
for (const w of [390, 768]) { await p.setViewportSize({ width: w, height: 900 }); for (const u of ['/admin/urunler', `/admin/urunler/${pid}`, '/admin/urunler/stok']) { await p.goto(B + u, { waitUntil: 'networkidle' }); log(`taşma ${w}px ${u}`, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)); } }
// temizlik: e2e ürünlerini arşivle, öne çıkanı geri al
sql(`update "Product" set status='ARCHIVED', "archivedAt"=now(), featured=false where name like 'E2E Test Vazo%'`);
sql(`update "Product" set featured=true where id in ('${ids.join("','")}')`);
log('konsol hataları', JSON.stringify(errs));
await b.close();
