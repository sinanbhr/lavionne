import { chromium } from 'playwright-core';
import { execSync } from 'node:child_process';
const B = process.env.BASE_URL ?? 'http://localhost:3000';
const sql = (q) => execSync(`psql "${process.env.DATABASE_URL.split('?')[0]}" -At -c "${q.replace(/"/g,'\\"')}"`).toString().trim();
const log = (...a) => console.log('•', ...a);
const fail = (m) => { console.log('✗ FAIL:', m); process.exitCode = 1; };
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args:['--no-sandbox'] });
const cust = await b.newPage({ viewport:{width:390,height:844} });
const errs=[]; cust.on('pageerror', e=>errs.push(e.message));
const api = (page, path, body) => page.evaluate(async ([path, body]) => { const r = await fetch(path, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body) }); return { status: r.status, json: await r.json().catch(()=>null) }; }, [path, body]);
await cust.goto(B + '/');
// 1) kayıt + doğrulama
const email = `e2e+${Date.now()}@lavionne.test`;
let r = await api(cust, '/api/account/register', { name:'Test Müşteri', email, phone:'05321234567', password:'GuvenliSifre2026', kvkk:true, marketingEmail:false, marketingSms:false });
log('register', r.status, JSON.stringify(r.json).slice(0,100));
await new Promise(r=>setTimeout(r,500));
const body = sql(`SELECT body FROM "OutboundMessage" WHERE "to"='${email}' AND "templateKey"='verify' ORDER BY "createdAt" DESC LIMIT 1`);
const code = body.match(/\d{6}/)?.[0];
r = await api(cust, '/api/account/verify', { code: '000000' }); log('verify wrong code', r.status);
r = await api(cust, '/api/account/verify', { code }); log('verify', r.status);
if (r.status !== 200) fail('verify');
// 2) sepet
const v = sql(`SELECT id||'|'||stock||'|'||reserved FROM "ProductVariant" WHERE sku='LV-002'`).split('|');
log('stock before', v[1], 'reserved', v[2]);
r = await api(cust, '/api/cart', { variantId: v[0], quantity: 2, mode:'add' }); log('cart add', r.status);
await cust.goto(B + '/sepetim', {waitUntil:'networkidle'});
await cust.screenshot({path:'test-results/m-sepet.png', fullPage:true});
// 3) ödeme
await cust.goto(B + '/odeme', {waitUntil:'networkidle'}); log('checkout page', cust.url().replace(B,''));
await cust.screenshot({path:'test-results/m-odeme.png', fullPage:true});
const idem = crypto.randomUUID();
const order = { idempotencyKey: idem, shippingAddress:{ fullName:'Test Müşteri', phone:'05321234567', city:'İstanbul', district:'Kadıköy', line:'Moda Cad. No:1 D:2' }, billing:{ type:'INDIVIDUAL', fullName:'Test Müşteri', address:'Moda Cad. No:1 D:2', city:'İstanbul', district:'Kadıköy' }, agree:true };
r = await api(cust, '/api/checkout', order); log('checkout', r.status, JSON.stringify(r.json));
const num = r.json?.orderNumber;
const r2 = await api(cust, '/api/checkout', order); log('checkout duplicate (same idempotency key)', r2.status, JSON.stringify(r2.json).slice(0,120));
log('orders with key', sql(`SELECT count(*) FROM "Order" WHERE "idempotencyKey"='${idem}'`));
log('reserved after order', sql(`SELECT reserved FROM "ProductVariant" WHERE sku='LV-002'`));
await cust.goto(B + r.json.redirectUrl, {waitUntil:'networkidle'});
await cust.screenshot({path:'test-results/m-3ds.png'});
await cust.getByRole('button', { name: 'Başarılı ödeme' }).click();
await cust.waitForURL(/odeme\/sonuc/, {timeout:20000}).catch(()=>fail('no redirect to sonuc'));
await cust.waitForLoadState('networkidle');
await cust.screenshot({path:'test-results/m-sonuc.png', fullPage:true});
log('order status', sql(`SELECT status FROM "Order" WHERE number='${num}'`), 'payment', sql(`SELECT string_agg(p.status::text, ',') FROM "Payment" p JOIN "Order" o ON o.id=p."orderId" WHERE o.number='${num}'`));
log('stock/reserved after pay', sql(`SELECT stock||'/'||reserved FROM "ProductVariant" WHERE sku='LV-002'`));
// 4) duplicate webhook: replay the processed event payload
const tok = sql(`SELECT p."providerToken" FROM "Payment" p JOIN "Order" o ON o.id=p."orderId" WHERE o.number='${num}' AND p.status='SUCCEEDED' LIMIT 1`);
r = await api(cust, '/api/payments/mock/simulate', { token: tok, result:'success' }); log('duplicate success webhook', r.status);
log('stock/reserved after duplicate', sql(`SELECT stock||'/'||reserved FROM "ProductVariant" WHERE sku='LV-002'`), 'movements SALE', sql(`SELECT count(*) FROM "StockMovement" m JOIN "ProductVariant" v ON v.id=m."variantId" WHERE v.sku='LV-002' AND m.type='SALE'`));
await new Promise(r=>setTimeout(r,5000));
log('invoices', sql(`SELECT string_agg(i.kind||':'||i.status||':'||i."isLegal",',') FROM "Invoice" i JOIN "Order" o ON o.id=i."orderId" WHERE o.number='${num}'`));
log('messages', sql(`SELECT string_agg("templateKey"||':'||status,',') FROM "OutboundMessage" WHERE "to"='${email}'`));
// IDOR: başka müşteri bu siparişi göremez
const other = await b.newPage(); await other.goto(B + '/');
await api(other, '/api/account/login', { email:'ornek@lavionne.test', password:'Ornek-musteri-2026' });
const idor = await other.goto(B + `/hesabim/siparisler/${num}`); log('IDOR other customer status', idor.status());
// 5) admin: kargo, teslim
const adm = await b.newPage({ viewport:{width:1440,height:1000} });
await adm.goto(B+'/admin/giris'); await adm.fill('input[name=email]',process.env.E2E_ADMIN_EMAIL ?? 'admin@lavionne.test'); await adm.fill('input[name=password]',process.env.E2E_ADMIN_PASSWORD ?? 'Lavionne-dev-2026');
await Promise.all([adm.waitForURL(u=>!u.pathname.startsWith('/admin/giris')), adm.click('form button')]);
const oid = sql(`SELECT id FROM "Order" WHERE number='${num}'`);
await adm.goto(`${B}/admin/siparisler/${oid}`);
await Promise.all([adm.waitForURL(/ok=/), adm.locator('.lv-next button', { hasText: 'Hazırlamaya al' }).click()]);
await adm.locator('.lv-next input[name=trackingNo]').fill('YK123456789'); await adm.locator('.lv-next select[name=carrier]').selectOption('yurtici');
await Promise.all([adm.waitForURL(u=>decodeURIComponent(u.search).includes('Gönderi kaydedildi')), adm.click('button:text("Kargoya ver ve müşteriye bildir")')]);
log('after shipment', sql(`SELECT status FROM "Order" WHERE id='${oid}'`), sql(`SELECT status FROM "Shipment" WHERE "orderId"='${oid}'`));
for (const st of ['IN_TRANSIT','DELIVERED']) {
  await adm.goto(`${B}/admin/siparisler/${oid}`);
  const s = adm.locator('form:has(button:text("Kargo hareketi ekle")) select[name=status]').first();
  const opts = await s.locator('option').allTextContents(); 
  await s.selectOption(st).catch(()=>log('opt missing', st, opts));
  await Promise.all([adm.waitForURL(/ok=|hata=/), adm.click('button:text("Kargo hareketi ekle")')]);
  log('shipment ->', st, decodeURIComponent(adm.url().split(/ok=|hata=/)[1]||''));
}
log('after delivery', sql(`SELECT status||' delivered:'||("deliveredAt" IS NOT NULL) FROM "Order" WHERE id='${oid}'`));
await new Promise(r=>setTimeout(r,4000));
log('loyalty', sql(`SELECT balance FROM "LoyaltyAccount" a JOIN "Customer" c ON c.id=a."customerId" WHERE c.email='${email}'`));
await adm.screenshot({path:'test-results/admin-order.png', fullPage:true});
// 6) yorum
const oi = sql(`SELECT id FROM "OrderItem" WHERE "orderId"='${oid}'`);
r = await api(cust, '/api/reviews', { orderItemId: oi, rating:5, body:'Çok zarif, tam fotoğraftaki gibi geldi.' }); log('review', r.status, JSON.stringify(r.json));
r = await api(cust, '/api/reviews', { orderItemId: oi, rating:4, body:'İkinci kez yorum denemesi yapıyorum.' }); log('review duplicate', r.status, JSON.stringify(r.json));
await adm.goto(`${B}/admin/yorumlar`); await Promise.all([adm.waitForURL(/ok=/), adm.click('button:text("Yayınla")')]);
const pdp = await cust.goto(B+'/urun/sculpture-obje-seckisi'); const html = await cust.content();
log('PDP AggregateRating present', html.includes('AggregateRating'), pdp.status());
// 7) kısmi iade
await adm.goto(`${B}/admin/siparisler/${oid}`);
await adm.click('summary:text("İade oluştur")'); await adm.locator(`input[name=qty_${oi}]`).fill('1'); await adm.locator('form:has(button:text("İadeyi oluştur")) input[name=reason]').fill('Müşteri vazgeçti (test)');
await Promise.all([adm.waitForURL(/ok=|hata=/), adm.click('button:text("İadeyi oluştur")')]);
log('refund', decodeURIComponent(adm.url().split(/ok=|hata=/)[1]||''));
await new Promise(r=>setTimeout(r,5000));
log('after refund', sql(`SELECT status FROM "Order" WHERE id='${oid}'`), 'stock', sql(`SELECT stock||'/'||reserved FROM "ProductVariant" WHERE sku='LV-002'`), 'refund', sql(`SELECT status FROM "Refund" WHERE "orderId"='${oid}'`), 'loyalty', sql(`SELECT balance FROM "LoyaltyAccount" a JOIN "Customer" c ON c.id=a."customerId" WHERE c.email='${email}'`));
log('invoices', sql(`SELECT string_agg(kind||':'||status,',') FROM "Invoice" WHERE "orderId"='${oid}'`));
// 8) askıya alma
const cid = sql(`SELECT id FROM "Customer" WHERE email='${email}'`);
await adm.goto(`${B}/admin/musteriler/${cid}`); await adm.locator('select[name=status]').selectOption('SUSPENDED'); await adm.fill('input[name=reason]','Test askı');
await Promise.all([adm.waitForURL(/ok=/), adm.click('button:text("Durumu değiştir")')]);
const me = await cust.evaluate(async()=> (await fetch('/api/account/me')).status); log('customer /me after suspend', me);
r = await api(cust, '/api/account/login', { email, password:'GuvenliSifre2026' }); log('login while suspended', r.status, JSON.stringify(r.json));
await adm.locator('select[name=status]').selectOption('ACTIVE'); await adm.fill('input[name=reason]','Test geri aç');
await adm.click('button:text("Durumu değiştir")');
for (let i = 0; i < 50 && sql(`SELECT status FROM "Customer" WHERE id='${cid}'`) !== 'ACTIVE'; i++) await new Promise((res) => setTimeout(res, 200));
r = await api(cust, '/api/account/login', { email, password:'GuvenliSifre2026' }); log('login after reactivate', r.status);
// 9) yetkisiz erişim
const anon = await b.newPage();
const a1 = await anon.request.get(B+'/admin/export/siparisler'); log('anon admin export', a1.status());
const a2 = await anon.request.post(B+'/api/checkout', { data: order, headers:{ origin: B } }); log('anon checkout', a2.status());
const a3 = await anon.request.post(B+'/api/cart', { data: { variantId: v[0], quantity:1, mode:'add' }, headers:{ origin: 'https://evil.example' } }); log('cross-origin POST', a3.status());
log('page errors', JSON.stringify(errs));
await b.close();
