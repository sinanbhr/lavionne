// Google etiketleri: CSP, yükleme sırası, e-ticaret olayları, tek seferlik satın alma / Ads dönüşümü
import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
const B = process.env.BASE_URL ?? 'http://localhost:3000';
const DB = process.env.DATABASE_URL.split('?')[0];
const sql = (q) => execSync(`psql "${DB}" -At -c "${q.replace(/"/g, '\\"')}"`).toString().trim();
const log = (...a) => console.log('•', ...a);
let failed = 0; const ok = (c, m) => { console.log(c ? '✓' : '✗', m); if (!c) { failed++; process.exitCode = 1; } };
const seoBackup = sql(`SELECT value::text FROM "Setting" WHERE key='seo'`);
sql(`UPDATE "Setting" SET value = value || '{"ga4Id":"G-TEST12345","adsId":"AW-779578683","adsLabel":"-KBvCKbH3dEdELva3fMC","gtmId":"GTM-TEST123"}'::jsonb WHERE key='seo'`);
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--no-sandbox'] });
try {
  // CSP
  const res = await fetch(B + '/');
  const csp = res.headers.get('content-security-policy');
  const connect = csp.split(';').find((d) => d.trim().startsWith('connect-src'));
  ok(connect.includes('https://ad.doubleclick.net'), 'CSP connect-src ad.doubleclick.net içeriyor');
  ok(!/connect-src[^;]*'unsafe-eval'/.test(csp) && !/ \* /.test(csp) && !csp.includes('https://*.doubleclick.net'), 'CSP: genel joker / unsafe-eval eklenmedi');

  const page = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const scripts = [];
  await page.route(/googletagmanager\.com\/(gtag\/js|gtm\.js)/, (r) => { scripts.push(r.request().url()); r.fulfill({ contentType: 'text/javascript', body: '' }); });
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const dl = () => page.evaluate(() => (window.dataLayer || []).map((x) => (x && typeof x === 'object' && 'length' in x && !Array.isArray(x)) ? Array.from(x) : x));
  const events = async (name) => (await dl()).filter((x) => Array.isArray(x) && x[0] === 'event' && x[1] === name);

  await page.goto(B + '/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Tümünü kabul et' }).first().click();
  await page.waitForTimeout(800);
  await page.evaluate(() => localStorage.setItem('lv_welcome_seen', String(Date.now())));
  await page.locator('.v6-welcome .v6-x').click({ timeout: 1500 }).catch(() => {});
  let d = await dl();
  const iConsent = d.findIndex((x) => Array.isArray(x) && x[0] === 'consent' && x[1] === 'default');
  const iCfgGa = d.findIndex((x) => Array.isArray(x) && x[0] === 'config' && x[1] === 'G-TEST12345');
  const iCfgAw = d.findIndex((x) => Array.isArray(x) && x[0] === 'config' && x[1] === 'AW-779578683');
  const iFirstEv = d.findIndex((x) => Array.isArray(x) && x[0] === 'event');
  ok(iConsent >= 0 && iConsent < iCfgGa && iCfgGa < iCfgAw && iCfgAw < iFirstEv, `sıra: consent default(${iConsent}) → GA4 config(${iCfgGa}) → Ads config(${iCfgAw}) → ilk olay(${iFirstEv})`);
  const cons = d[iConsent][2];
  ok(['analytics_storage', 'ad_storage', 'ad_user_data', 'ad_personalization'].every((k) => cons[k] === 'granted'), 'Consent Mode v2: dört sinyal de var (kabul → granted)');
  ok(scripts.filter((u) => u.includes('gtag/js')).length === 1 && scripts.filter((u) => u.includes('gtm.js')).length === 1, `gtag.js 1 kez, gtm.js 1 kez yüklendi (${scripts.length})`);
  const vil = await events('view_item_list');
  ok(vil.length >= 1 && vil.every((e) => e[2].send_to === 'G-TEST12345' && e[2].items[0].item_id && e[2].items[0].item_brand === 'LA VIONNE'), `view_item_list (${vil.length} liste), öğe kimliği ve marka var, yalnız GA4'e`);
  const dlEcom = d.filter((x) => x && !Array.isArray(x) && x.event && x.ecommerce);
  ok(dlEcom.length === 0, 'GA4 etiketi varken ayrıca dataLayer ecommerce olayı basılmıyor (mükerrer yok)');

  // select_item → view_item
  await page.locator('#featuredGrid .product h3 a, .products .product h3 a').first().click();
  await page.waitForURL(/\/urun\//); await page.waitForTimeout(800);
  // SPA geçişinde dataLayer korunur
  ok((await events('select_item')).length === 1, 'select_item 1 kez');
  const vi = await events('view_item');
  ok(vi.length === 1 && vi[0][2].items[0].item_id && vi[0][2].value > 0, 'view_item 1 kez, SKU ve tutar var');

  // add_to_cart (PDP) + view_cart (çekmece)
  await page.locator('.lv-qty .btn').click();
  await page.waitForSelector('.lv-cart-confirm, .drawer.open, [aria-label="Ürün adedi"]', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(1500);
  let atc = await events('add_to_cart');
  ok(atc.length === 1 && atc[0][2].items[0].quantity === 1 && atc[0][2].currency === 'TRY', 'add_to_cart 1 kez (adet 1, TRY)');
  ok((await events('view_cart')).length === 1, 'view_cart (sepet çekmecesi) 1 kez');
  // adet artır / azalt
  const inc = page.locator('.drawer [aria-label="Adedi artır"], dialog [aria-label="Adedi artır"]').first();
  if (await inc.count()) {
    await inc.click(); await page.waitForTimeout(1200);
    atc = await events('add_to_cart'); ok(atc.length === 2 && atc[1][2].items[0].quantity === 1, 'adet artışı → add_to_cart (+1)');
    await page.locator('.drawer [aria-label="Adedi azalt"], dialog [aria-label="Adedi azalt"]').first().click(); await page.waitForTimeout(1200);
    const rfc = await events('remove_from_cart'); ok(rfc.length === 1 && rfc[0][2].items[0].quantity === 1, 'adet azalışı → remove_from_cart (−1)');
  } else log('sepet adet düğmeleri bulunamadı (atlandı)');

  // müşteri girişi (ödeme sayfası için)
  const api = (path, body) => page.evaluate(async ([path, body]) => { const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(() => null) }; }, [path, body]);
  const email = `ga+${Date.now()}@lavionne.test`;
  await api('/api/account/register', { name: 'GA Test', email, phone: '05321234567', password: 'GuvenliSifre2026', kvkk: true, marketingEmail: false, marketingSms: false });
  await page.waitForTimeout(500);
  const code = sql(`SELECT body FROM "OutboundMessage" WHERE "to"='${email}' AND "templateKey"='verify' ORDER BY "createdAt" DESC LIMIT 1`).match(/\d{6}/)?.[0];
  await api('/api/account/verify', { code });
  await api('/api/account/login', { email, password: 'GuvenliSifre2026' });
  const v = sql(`SELECT id FROM "ProductVariant" WHERE sku='LV-002'`);
  await api('/api/cart', { variantId: v, quantity: 1, mode: 'add' });
  // begin_checkout: ödeme sayfasında 1 kez
  await page.goto(B + '/odeme', { waitUntil: 'networkidle' });
  if (page.url().includes('/odeme')) {
    await page.waitForTimeout(1200);
    const bc = await events('begin_checkout');
    ok(bc.length === 1 && bc[0][2].items.length >= 1, `begin_checkout 1 kez (${bc.length})`);
    // Formu gönder: add_shipping_info + add_payment_info (sipariş isteği test için kesilir, iki kez gönderilse de olaylar 1 kez)
    await page.route('**/api/checkout', (r) => r.fulfill({ status: 400, contentType: 'application/json', body: '{"error":"test"}' }));
    const form = page.locator('form').filter({ has: page.locator('input[name=fullName]') }).first();
    await form.locator('input[name=fullName]').fill('GA Test'); await form.locator('input[name=phone]').fill('05321234567');
    await form.locator('input[name=city]').fill('İstanbul'); await form.locator('input[name=district]').fill('Kadıköy');
    await form.locator('[name=line]').fill('Moda Cad. No:1');
    await form.locator('input[name=agree]').check();
    for (let k = 0; k < 2; k++) { await form.locator('button[type=submit]').last().click(); await page.waitForTimeout(1200); }
    const asi = await events('add_shipping_info'), api2 = await events('add_payment_info');
    ok(asi.length === 1 && asi[0][2].shipping_tier && api2.length === 1 && api2[0][2].payment_type, `add_shipping_info ${asi.length} / add_payment_info ${api2.length} (iki gönderimde bir kez)`);
    ok((await events('begin_checkout')).length === 1, 'gönderimde ikinci begin_checkout yok');
    await page.unroute('**/api/checkout');
  } else log('ödeme sayfası girişe yönlendirdi:', page.url());
  ok(!JSON.stringify(await dl()).match(/@|05\d{9}|tckn/i), 'dataLayer içinde e-posta / telefon / kimlik yok');

  // Satın alma: başarılı ödeme
  const order = (k) => ({ idempotencyKey: k, shippingAddress: { fullName: 'GA Test', phone: '05321234567', city: 'İstanbul', district: 'Kadıköy', line: 'Moda Cad. No:1' }, billing: { type: 'INDIVIDUAL', fullName: 'GA Test', address: 'Moda Cad. No:1', city: 'İstanbul', district: 'Kadıköy' }, agree: true });
  let r = await api('/api/checkout', order(crypto.randomUUID()));
  const num = r.json.orderNumber;
  await page.goto(B + r.json.redirectUrl, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Başarılı ödeme' }).click();
  await page.waitForURL(/odeme\/sonuc/); await page.waitForTimeout(1500);
  const conv = async () => (await dl()).filter((x) => Array.isArray(x) && x[0] === 'event' && x[1] === 'conversion');
  ok((await events('purchase')).length === 0 && (await conv()).length === 0, 'PayTR test (sandbox) ödemesi → purchase / Ads dönüşümü YOK');
  sql(`UPDATE "Order" SET "isTest"=false, "webConversionAt"=NULL WHERE number='${num}'`);
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(1500);
  const pu = await events('purchase'); const cv = await conv();
  ok(pu.length === 1 && pu[0][2].transaction_id === num && pu[0][2].value > 0 && pu[0][2].items.length >= 1, `purchase 1 kez (transaction_id ${num}, değer ${pu[0]?.[2].value})`);
  ok(cv.length === 1 && cv[0][2].send_to === 'AW-779578683/-KBvCKbH3dEdELva3fMC' && cv[0][2].transaction_id === num && cv[0][2].currency === 'TRY' && cv[0][2].value === pu[0][2].value, 'Ads dönüşümü 1 kez: send_to, value, TRY, transaction_id doğru');
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForTimeout(1500);
  ok((await events('purchase')).length === 0 && (await conv()).length === 0, 'sayfa yenilendi → yeni purchase / dönüşüm YOK');
  await page.goto(B + `/odeme/sonuc?siparis=${num}`, { waitUntil: 'networkidle' }); await page.waitForTimeout(1200);
  ok((await events('purchase')).length === 0 && (await conv()).length === 0, 'tekrar ziyaret → yeni purchase / dönüşüm YOK');

  // Başarısız ödeme
  await api('/api/cart', { variantId: v, quantity: 1, mode: 'add' });
  r = await api('/api/checkout', order(crypto.randomUUID()));
  const num2 = r.json.orderNumber;
  sql(`UPDATE "Order" SET "isTest"=false WHERE number='${num2}'`);
  await page.goto(B + r.json.redirectUrl, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Başarısız ödeme' }).click();
  await page.waitForURL(/odeme\/sonuc/); await page.waitForTimeout(1500);
  ok((await events('purchase')).length === 0 && (await conv()).length === 0, `başarısız ödeme (${num2}) → purchase / dönüşüm YOK`);
  await page.waitForTimeout(1500);
  const mails = sql(`SELECT string_agg("templateKey", ',') FROM "OutboundMessage" WHERE "to"='${email}'`);
  log('müşteri e-postaları:', mails);
  ok(!mails.split(',').includes('order'), 'ödeme öncesi "siparişiniz alındı" e-postası yok');
  ok(errs.length === 0, 'sayfa hatası yok ' + JSON.stringify(errs));
} finally {
  await b.close();
  sql(`UPDATE "Setting" SET value = '${seoBackup.replace(/'/g, "''")}'::jsonb WHERE key='seo'`);
}
console.log(failed ? `${failed} kontrol başarısız` : 'tümü geçti');
