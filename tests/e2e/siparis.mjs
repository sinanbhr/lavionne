// Sipariş operasyon ekranı + canlı bildirim E2E. Gereken: çalışan sunucu, DATABASE_URL (psql), yönetici hesabı.
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
const B = process.env.BASE_URL ?? 'http://localhost:3100';
const DB = (process.env.DATABASE_URL ?? '').split('?')[0];
const sql = (q) => execSync(`psql "${DB}" -tAc ${JSON.stringify(q)}`).toString().trim();
const log = (...a) => console.log('•', ...a);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await b.newContext({ viewport: { width: 1440, height: 1000 } });
const p = await ctx.newPage();
const errs = []; p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); }); p.on('pageerror', (e) => errs.push(e.message));
await p.goto(B + '/admin/giris');
await p.fill('input[name=email]', process.env.E2E_ADMIN_EMAIL ?? 'admin@lavionne.test'); await p.fill('input[name=password]', process.env.E2E_ADMIN_PASSWORD ?? 'Lavionne-dev-2026');
await Promise.all([p.waitForURL((u) => !u.pathname.startsWith('/admin/giris')), p.click('form button')]);

const [o1, o2, o3] = sql(`select id from "Order" where "isDemo"=false order by "placedAt" asc limit 3`).split('\n');
const num = (id) => sql(`select number from "Order" where id='${id}'`);
sql(`update "Order" set status='PAID' where id in ('${o2}','${o3}')`);

await p.goto(B + '/admin/siparisler', { waitUntil: 'networkidle' });
log('sekmeler', (await p.locator('.lv-tabs a').allTextContents()).map((t) => t.replace(/\s+/g, ' ').trim()).join(' | '));
log('varsayılan sekme', await p.locator('.lv-tabs a.active').textContent());
log('satır', await p.locator('.lv-ordtable tbody tr').count(), 'hazırlamaya al düğmesi', await p.locator('button', { hasText: 'Hazırlamaya al' }).count());

// Canlı bildirim: sayfa açıkken bir siparişin ödemesi onaylanır
await p.mouse.click(5, 5); // ses kilidini açan kullanıcı etkileşimi
sql(`update "Order" set status='PAID', "paidAt"=now() where id='${o1}'`);
const t0 = Date.now();
await p.locator('.lv-alert').first().waitFor({ timeout: 25000 });
log('canlı bildirim', ((Date.now() - t0) / 1000).toFixed(1) + ' sn', JSON.stringify(await p.locator('.lv-alert').first().innerText()));
log('menü sayacı', await p.locator('#adminNav .newCount').textContent());

// Liste: tek tıkla hazırlamaya al
const row = p.locator('tr', { hasText: num(o1) });
await Promise.all([p.waitForURL(/ok=/), row.locator('button', { hasText: 'Hazırlamaya al' }).click()]);
log('hazırla', decodeURIComponent(p.url().split('ok=')[1]), '→', sql(`select status from "Order" where id='${o1}'`));

// Toplu: iki siparişi seç, hazırlamaya al
await p.goto(B + '/admin/siparisler?sekme=yeni', { waitUntil: 'networkidle' });
for (const id of [o2, o3]) await p.check(`input[name=ids][value="${id}"]`);
await Promise.all([p.waitForURL(/ok=/), p.click('text=Seçilen yeni siparişleri hazırlamaya al')]);
log('toplu', decodeURIComponent(p.url().split('ok=')[1]), '→', sql(`select string_agg(status::text, ',') from "Order" where id in ('${o2}','${o3}')`));

// Detay: adım çubuğu, kargoya ver, teslim
await p.goto(B + `/admin/siparisler/${o1}`, { waitUntil: 'networkidle' });
log('adımlar', (await p.locator('.lv-steps li').allTextContents()).map((s) => s.slice(0, 22)).join(' | '), 'aktif:', await p.locator('.lv-steps li.current').first().textContent());
await p.locator('.lv-next input[name=trackingNo]').fill('E2E' + Date.now());
await Promise.all([p.waitForURL(/ok=/), p.click('text=Kargoya ver ve müşteriye bildir')]);
log('kargoya ver →', sql(`select status from "Order" where id='${o1}'`), 'mesaj', sql(`select count(*) from "OutboundMessage" where "templateKey"='shipping' and "dedupeKey" like 'ship:${o1}:%'`));
await Promise.all([p.waitForURL((u) => decodeURIComponent(u.search).includes('Kargo durumu')), p.click('text=Teslim edildi olarak işaretle')]);
log('teslim →', sql(`select status from "Order" where id='${o1}'`));
await p.screenshot({ path: 'test-results/siparis-detay.png', fullPage: true });

// Yazdırma
const pr = await ctx.newPage();
await pr.goto(B + `/admin/yazdir/siparis?id=${o2}&id=${o3}`, { waitUntil: 'networkidle' });
log('paketleme fişi', await pr.locator('.lv-slip').count(), 'fiyat sütunu yok:', (await pr.locator('th', { hasText: 'Tutar' }).count()) === 0, 'sidebar yok:', (await pr.locator('.sidebar').count()) === 0);
await pr.close();

// Liste ekran görüntüsü + mobil taşma
await p.goto(B + '/admin/siparisler?sekme=tumu', { waitUntil: 'networkidle' });
await p.screenshot({ path: 'test-results/siparis-liste.png' });
for (const w of [390, 768]) {
  await p.setViewportSize({ width: w, height: 900 });
  for (const u of ['/admin/siparisler?sekme=tumu', `/admin/siparisler/${o2}`]) {
    await p.goto(B + u, { waitUntil: 'networkidle' });
    log(`taşma ${w}px ${u.split('?')[0]}`, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
  }
}
await p.setViewportSize({ width: 390, height: 900 }); await p.goto(B + `/admin/siparisler/${o2}`, { waitUntil: 'networkidle' }); await p.screenshot({ path: 'test-results/siparis-detay-mobil.png', fullPage: true });
// Yetkisiz akış isteği
const anon = await b.newContext(); const r = await anon.request.get(B + '/admin/api/siparis-akisi'); log('anonim akış', r.status());
log('konsol hataları', JSON.stringify(errs));
await b.close();
