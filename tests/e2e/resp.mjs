import { chromium } from 'playwright-core';
const B = process.env.BASE_URL ?? 'http://localhost:3000';
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH, args:['--no-sandbox'] });
const pages=['/','/urunler','/urun/colonne-mum-seti','/koleksiyonlar/dekoratif-mumlar','/sepetim','/blog','/blog/mum-bakimi','/hikayemiz','/siparis-takibi','/hesabim/giris','/hesabim/kayit','/sayfa/kvkk-aydinlatma-metni','/arama?q=mum'];
for (const w of [320,375,390,430,768,1024,1440]) {
  const ctx = await b.newContext({ viewport:{width:w,height:900} });
  const p = await ctx.newPage(); const errs=[]; p.on('pageerror',e=>errs.push(e.message)); p.on('console',m=>{if(m.type()==='error')errs.push(m.text().slice(0,120))});
  const bad=[];
  for (const u of pages) { const r=await p.goto(B+u,{waitUntil:'networkidle'}); const ov=await p.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth); if(ov>0||r.status()>=400) bad.push(`${u}:${r.status()}:ov${ov}`); }
  // small tap targets in cart (stepper) at mobile
  console.log(w, bad.length?bad.join(' '):'ok', errs.length?'ERR '+JSON.stringify([...new Set(errs)].slice(0,3)):'');
  if (w===390) { await p.goto(B+'/',{waitUntil:'networkidle'}); await p.screenshot({path:'test-results/m390-home.png'}); await p.goto(B+'/urun/colonne-mum-seti',{waitUntil:'networkidle'}); await p.screenshot({path:'test-results/m390-pdp.png', fullPage:false}); }
  await ctx.close();
}
await b.close();
