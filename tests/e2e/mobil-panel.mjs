// Yönetim paneli telefon düzeni E2E: alt çubuk, tam ekran menü, taşma, kart görünümü, dokunma alanları.
// Gereken: çalışan sunucu, yönetici hesabı. Veri değiştirmez.
import { chromium } from 'playwright-core';
const B = process.env.BASE_URL ?? 'http://localhost:3000';
const log = (...a) => console.log('•', ...a);
const check = (ok, m) => { console.log(ok ? '✓' : '✗ FAIL:', m); if (!ok) process.exitCode = 1; };
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
const first = await b.newContext();
const lp = await first.newPage();
await lp.goto(B + '/admin/giris');
await lp.fill('input[name=email]', process.env.E2E_ADMIN_EMAIL ?? 'admin@lavionne.test'); await lp.fill('input[name=password]', process.env.E2E_ADMIN_PASSWORD ?? 'Lavionne-dev-2026');
await Promise.all([lp.waitForURL((u) => !u.pathname.startsWith('/admin/giris')), lp.click('form button')]);
const storageState = await first.storageState();
const mods = ['', 'siparisler', 'urunler', 'urunler/yeni', 'urunler/stok', 'kategoriler', 'vitrin', 'yorumlar', 'kargo', 'kargo/iadeler', 'musteriler', 'kuponlar', 'sadakat', 'personel', 'blog', 'bulten', 'seo', 'finans', 'yetkiler', 'yetkiler/entegrasyonlar', 'iletisim', 'popup', 'temalar', 'marka', 'reklam'];

for (const w of [320, 390, 430]) {
  const ctx = await b.newContext({ storageState, viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true });
  const queue = [...mods], bad = [];
  await Promise.all([1, 2, 3, 4].map(async () => {
    const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    for (let m = queue.shift(); m !== undefined; m = queue.shift()) {
      errs.length = 0;
      const r = await p.goto(`${B}/admin/${m}`, { waitUntil: 'networkidle' });
      const x = await p.evaluate((W) => ({
        ov: document.documentElement.scrollWidth - W,
        tables: [...document.querySelectorAll('.tablewrap')].filter((t) => t.scrollWidth > t.clientWidth + 1).length,
        top: Math.round(document.querySelector('.adminmain h2').getBoundingClientRect().top),
        zoom: [...document.querySelectorAll('.adminmain :is(select,textarea,input:not([type=checkbox],[type=radio],[type=hidden],[type=color],[type=range]))')].filter((i) => i.getBoundingClientRect().width && parseFloat(getComputedStyle(i).fontSize) < 16).length,
      }), w);
      if (r.status() !== 200 || x.ov > 0 || x.tables || x.top > 260 || x.zoom || errs.length) bad.push(`${m || 'genel'} ${r.status()} ${JSON.stringify(x)} ${errs[0] ?? ''}`);
    }
  }));
  check(!bad.length, `${w}px: ${mods.length} sayfada taşma, yana kayan tablo ve yakınlaştıran alan yok; başlık ilk ekranda ${bad.join(' | ')}`);
  await ctx.close();
}

const ctx = await b.newContext({ storageState, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
const p = await ctx.newPage();
await p.goto(B + '/admin/siparisler', { waitUntil: 'networkidle' });
check(!(await p.locator('.sidebar').isVisible()) && await p.locator('.lv-mtabs').isVisible(), 'telefonda yan menü gizli, alt çubuk görünür');
await p.addStyleTag({ content: '.demoNote{display:none!important}' }); // canlı ortamda test bandı yoktur
const alertBox = await p.locator('.lv-alertbar .mini').first().boundingBox(), tabBox = await p.locator('.lv-tabs').boundingBox();
check(alertBox.y + alertBox.height <= tabBox.y, 'bildirim düğmesi sekmelerin üstüne binmez');
await p.locator('.lv-mtabs button').tap();
check(await p.locator('.lv-msheet').isVisible(), 'Menü düğmesi tüm bölümleri açar');
const reach = new Set([...await p.locator('.lv-mtabs a').evaluateAll((l) => l.map((a) => a.getAttribute('href'))), ...await p.locator('.lv-msheet li a').evaluateAll((l) => l.map((a) => a.getAttribute('href')))]);
const desk = await p.locator('#adminNav a').evaluateAll((l) => l.map((a) => a.getAttribute('href')));
check(desk.every((h) => reach.has(h)), `masaüstü menüsündeki ${desk.length} bölümün hepsine telefondan ulaşılır`);
await p.locator('.lv-msheet a', { hasText: 'Kuponlar' }).tap(); await p.waitForURL(/kuponlar/);
check(!(await p.locator('.lv-msheet').isVisible()), 'bölüm seçilince menü kapanır');
await p.goto(B + '/admin/urunler', { waitUntil: 'networkidle' });
if (await p.locator('.lv-prodcards input[name=ids]').count()) {
  check(!(await p.locator('.lv-bulk').isVisible()), 'seçim yokken toplu işlemler gizli');
  await p.locator('.lv-prodcards input[name=ids]').first().tap();
  check(await p.locator('.lv-bulk').isVisible(), 'seçim yapılınca toplu işlemler açılır');
}
await p.setViewportSize({ width: 1280, height: 900 });
check(await p.locator('.sidebar').isVisible() && !(await p.locator('.lv-mtabs').isVisible()) && !(await p.locator('.lv-mtop').isVisible()), 'masaüstünde yan menü aynen durur, telefon öğeleri gizli');
log('bitti');
await b.close();
