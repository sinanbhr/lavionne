/**
 * Seed. Temel kayıtlar (ayarlar, şablonlar, yasal taslaklar, sadakat ayarları) her ortamda idempotent oluşturulur.
 * DEMO veriler (ürün, kategori, blog, örnek müşteri/sipariş) YALNIZCA development/test ortamında ve isDemo=true işaretiyle eklenir.
 */
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/lib/crypto";
import { DEFAULT_TEMPLATES } from "../src/lib/services/templates";
import { circleToDunya } from "../src/lib/dunya";

const db = new PrismaClient();
const env = process.env.APP_ENV ?? "development";
const demo = env === "development" || env === "test";

const LEGAL: { key: string; slug: string; title: string; body: string }[] = [
  { key: "kvkk", slug: "kvkk-aydinlatma-metni", title: "KVKK Aydınlatma Metni", body: "## Veri sorumlusu\n\n[Şirket unvanı, MERSİS no ve adres — işletme bilgileri girildiğinde doldurulacak]\n\n## İşlenen kişisel veriler\n\nKimlik, iletişim, müşteri işlem, pazarlama (açık rıza ile) ve işlem güvenliği verileri.\n\n## İşleme amaçları ve hukuki sebepler\n\nSözleşmenin kurulması ve ifası, hukuki yükümlülüklerin yerine getirilmesi, meşru menfaat ve açık rıza.\n\n## Aktarım\n\nÖdeme kuruluşu, kargo firması, e-fatura entegratörü ve barındırma hizmet sağlayıcıları ile hizmetin gerektirdiği ölçüde.\n\n## Haklarınız\n\nKVKK m.11 kapsamındaki haklarınız için [iletişim adresi] üzerinden başvurabilirsiniz." },
  { key: "cerez", slug: "cerez-politikasi", title: "Çerez Politikası", body: "## Çerez kategorileri\n\n- Zorunlu: sepet, oturum, güvenlik\n- İşlevsel: tercihler\n- Analitik: ziyaret ve performans ölçümü (yalnızca izinle)\n- Pazarlama: reklam ölçümü (yalnızca izinle)\n\n## Tercihlerinizi yönetme\n\nSayfa altındaki “Çerez tercihlerim” bağlantısıyla dilediğiniz zaman değiştirebilirsiniz." },
  { key: "gizlilik", slug: "gizlilik-politikasi", title: "Gizlilik Politikası", body: "Kart bilgileriniz LA VIONNE sunucularında işlenmez ve saklanmaz. Ödemeler 3D Secure ile lisanslı ödeme kuruluşu üzerinden alınır.\n\n[Hukuki onay bekleyen taslak metin]" },
  { key: "mesafeli-satis", slug: "mesafeli-satis-sozlesmesi", title: "Mesafeli Satış Sözleşmesi", body: "## Taraflar\n\n[Satıcı bilgileri]\n\n## Konu\n\nAlıcının elektronik ortamda sipariş verdiği ürünlerin satışı ve teslimi.\n\n## Cayma hakkı\n\nAlıcı, teslimden itibaren 14 gün içinde gerekçe göstermeksizin cayma hakkına sahiptir.\n\n[Hukuki onay bekleyen taslak metin]" },
  { key: "on-bilgilendirme", slug: "on-bilgilendirme-formu", title: "Ön Bilgilendirme Formu", body: "[Ürünlerin temel nitelikleri, toplam fiyat, teslimat ve cayma hakkı bilgileri — hukuki onay bekleyen taslak]" },
  { key: "teslimat-iade", slug: "teslimat-ve-iade", title: "Teslimat ve İade", body: "## Teslimat\n\nSiparişleriniz 1–3 iş günü içinde kargoya verilir.\n\n## İade\n\nTeslimden itibaren 14 gün içinde iade talebinde bulunabilirsiniz. Kullanılmış mumlar hijyen nedeniyle iade kapsamı dışında olabilir.\n\n[Hukuki onay bekleyen taslak metin]" },
  { key: "ticari-ileti", slug: "ticari-elektronik-ileti-izni", title: "Ticari Elektronik İleti İzni", body: "[Ticari elektronik ileti onay metni — İYS ile uyumlu, hukuki onay bekleyen taslak]" },
];

async function base() {
  for (const t of DEFAULT_TEMPLATES) {
    await db.messageTemplate.upsert({ where: { key_channel: { key: t.key, channel: t.channel } }, create: { key: t.key, channel: t.channel, name: t.name, subject: t.subject, body: t.body, marketing: !!t.marketing }, update: {} });
  }
  // Eski varsayılan konu satırı (panelden değiştirilmemişse) yenisiyle güncellenir
  await db.messageTemplate.updateMany({ where: { key: "payment_success", channel: "EMAIL", subject: "Ödemeniz onaylandı · {{siparisNo}}" }, data: { subject: "Siparişiniz alındı, ödemeniz onaylandı · {{siparisNo}}" } });
  for (const p of LEGAL) {
    await db.page.upsert({ where: { key: p.key }, create: { ...p, status: "PUBLISHED", legalDraft: true, version: "taslak-2026-12", noindex: true }, update: {} });
  }
  await db.page.upsert({ where: { key: "hikayemiz" }, create: { key: "hikayemiz", slug: "hikayemiz", title: "Hikâyemiz", status: "PUBLISHED", body: "Bizce sanat yalnızca duvarlarda sergilenmez. Bazen bir mumun ışığında, bazen bir objenin dokusunda, bazen de yaşam alanınızın en küçük köşesinde hayat bulur.\n\nLavionne, gündelik anları güzelleştirmek, mekânlara ruh katmak ve sıradan olanı özel kılmak için var." }, update: {} });
  await db.homeSettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  await db.loyaltySettings.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });
  await db.orderCounter.upsert({ where: { id: 1 }, create: { id: 1, value: 100000 }, update: {} });
  if ((await db.loyaltyTier.count()) === 0) {
    await db.loyaltyTier.createMany({ data: [
      { name: "Dünya", minSpendKurus: 0, earnRateBps: 100, perks: "Her 1 ₺ için 1 puan (örnek oran — panelden değiştirin)", sortOrder: 0 },
      { name: "Dünya Gold", minSpendKurus: 1000000, earnRateBps: 200, perks: "2 kat puan, erken erişim (örnek)", sortOrder: 1 },
    ] });
  }
}

/** "Circle" → "Dünya" adı: kayıtlı şablon, seviye ve ayar metinlerinde bir kez dönüştürülür (idempotent). */
async function circleRename() {
  for (const t of await db.loyaltyTier.findMany({ where: { name: { contains: "Circle" } } })) await db.loyaltyTier.update({ where: { id: t.id }, data: { name: circleToDunya(t.name), perks: t.perks ? circleToDunya(t.perks) : t.perks } });
  for (const t of await db.messageTemplate.findMany({ where: { OR: [{ body: { contains: "Circle" } }, { subject: { contains: "Circle" } }, { name: { contains: "Circle" } }] } }))
    await db.messageTemplate.update({ where: { id: t.id }, data: { body: circleToDunya(t.body), subject: t.subject ? circleToDunya(t.subject) : t.subject, name: circleToDunya(t.name) } });
  for (const st of await db.setting.findMany({ where: { key: { not: "integrations_enc" } } })) {
    const raw = JSON.stringify(st.value);
    if (raw.includes("Circle")) await db.setting.update({ where: { key: st.key }, data: { value: JSON.parse(circleToDunya(raw)) } });
  }
  const home = await db.homeSettings.findUnique({ where: { id: 1 } });
  if (home?.blocks && JSON.stringify(home.blocks).includes("Circle")) await db.homeSettings.update({ where: { id: 1 }, data: { blocks: JSON.parse(circleToDunya(JSON.stringify(home.blocks))) } });
}

async function demoData() {
  const media = async (file: string, alt: string) =>
    db.media.upsert({ where: { storageKey: `demo/${file}` }, create: { url: `/media/demo/${file}`, storageKey: `demo/${file}`, mime: "image/webp", width: 1024, height: 1024, sizeBytes: 30000, alt }, update: {} });
  const m1 = await media("urun-1.webp", "Fildişi sütun formunda dekoratif mum koleksiyonu");
  const m2 = await media("urun-2.webp", "Heykelsi büst ve organik formda mumlar");
  const m3 = await media("urun-3.webp", "Vazo ve mumluklardan oluşan dekorasyon koleksiyonu");
  const cat = async (slug: string, name: string, sortOrder: number, imageId: string, description: string) =>
    db.category.upsert({ where: { slug }, create: { slug, name, sortOrder, imageId, description, isDemo: true }, update: {} });
  const cMum = await cat("dekoratif-mumlar", "Işık & Mum", 1, m1.id, "El yapımı, heykelsi formlarda dekoratif mumlar.");
  const cObje = await cat("dekoratif-objeler", "Form & Obje", 2, m2.id, "Mekâna karakter katan heykelsi objeler.");
  const cSet = await cat("yasam-setleri", "Yaşam Setleri", 3, m3.id, "Vazo, mumluk ve objelerden oluşan kompozisyonlar.");
  const prod = async (slug: string, name: string, categoryId: string, mediaId: string, alt: string, sku: string, price: number, stock: number, order: number) => {
    const ex = await db.product.findUnique({ where: { slug } });
    if (ex) return ex;
    return db.product.create({ data: {
      slug, name, categoryId, status: "PUBLISHED", featured: true, featuredOrder: order, isDemo: true,
      shortDesc: "Doğal tonlarda, heykelsi formuyla yaşam alanınıza karakter katan Lavionne seçkisi.",
      description: "DEMO ÜRÜN — gerçek katalog girildiğinde ölçüler, içerik ve bakım bilgileri yayınlanacaktır.",
      careInfo: "Mumu yanarken gözetimsiz bırakmayın. İlk yakışta yüzeyin tamamen erimesini bekleyin.",
      images: { create: [{ mediaId, alt, sortOrder: 0 }] },
      variants: { create: [{ sku, name: "Standart", priceKurus: price, costKurus: Math.round(price * 0.4), stock, movements: { create: { type: "INITIAL", quantity: stock, reason: "Demo seed" } } }] },
    } });
  };
  await prod("colonne-mum-seti", "Colonne Mum Seti", cMum.id, m1.id, "Colonne Mum Seti — fildişi sütun mumlar", "LV-001", 69000, 24, 1);
  await prod("sculpture-obje-seckisi", "Sculpture Obje Seçkisi", cObje.id, m2.id, "Sculpture Obje Seçkisi — büst ve organik mumlar", "LV-002", 119000, 16, 2);
  await prod("forme-yasam-seti", "Forme Yaşam Seti", cSet.id, m3.id, "Forme Yaşam Seti — vazo ve mumluk kompozisyonu", "LV-003", 149000, 12, 3);

  const post = async (slug: string, title: string, category: string, mins: number, excerpt: string, coverId: string, alt: string, body: string, daysAgo: number) =>
    db.blogPost.upsert({ where: { slug }, create: { slug, title, category, readMinutes: mins, excerpt, coverId, coverAlt: alt, body, status: "PUBLISHED", publishAt: new Date(Date.now() - daysAgo * 864e5), author: "LA VIONNE", isDemo: true }, update: {} });
  await post("yavas-yasamin-mekanlara-yansimasi", "Yavaş yaşamın mekânlara yansıması.", "Dekorasyon", 4, "Doğal dokular ve dengeli formlarla sade ama karakterli bir ev.", m3.id, "Doğal tonlarda vazo ve obje kompozisyonu", "Bir mekânda az sayıda, özenle seçilmiş obje güçlü bir etki yaratabilir. Doğal tonları farklı dokularla bir araya getirerek dengeli bir kompozisyon oluşturun.\n\n[Örnek editoryal içerik]", 3);
  await post("mum-bakimi", "Dekoratif mumların uzun ömrü.", "Bakım rehberi", 3, "Mumlarınızı güvenle ve özenle kullanmanın incelikleri.", m1.id, "Sütun mumları ve kibrit seti", "## İlk yakış\n\nİlk yakışta yüzeyin tamamen erimesini bekleyin.\n\n## Fitil bakımı\n\nFitili her kullanımdan önce 5 mm kalacak şekilde kesin.\n\n[Örnek editoryal içerik — [Işık & Mum koleksiyonu](/koleksiyonlar/dekoratif-mumlar)]", 2);
  await post("bir-hediyenin-anlatabilecegi-hikaye", "Bir hediyenin anlatabileceği hikâye.", "İlham", 5, "Sevdiklerinize anlam taşıyan parçalar seçin.", m2.id, "Heykelsi obje ve mumlardan hediye kompozisyonu", "Sevdiklerinize anlam taşıyan parçalar seçin.\n\n[Örnek editoryal içerik]", 1);

  // Geliştirme yöneticisi (yalnızca development/test)
  const adminEmail = "admin@lavionne.test";
  if (!(await db.staffUser.findUnique({ where: { email: adminEmail } }))) {
    await db.staffUser.create({ data: { email: adminEmail, name: "Geliştirme Yöneticisi", role: "OWNER", passwordHash: await hashPassword(process.env.DEV_ADMIN_PASSWORD ?? "Lavionne-dev-2026") } });
  }
  // Örnek müşteri (doğrulanmış) — DEMO
  if (!(await db.customer.findUnique({ where: { email: "ornek@lavionne.test" } }))) {
    await db.customer.create({ data: { email: "ornek@lavionne.test", name: "Örnek Müşteri", phone: "05550000000", passwordHash: await hashPassword("Ornek-musteri-2026"), emailVerifiedAt: new Date(), isDemo: true, loyaltyAccount: { create: {} } } });
  }
  await db.coupon.upsert({ where: { code: "HOSGELDIN10" }, create: { code: "HOSGELDIN10", kind: "PERCENT", value: 1000, minCartKurus: 50000, usageLimit: 100, perCustomer: 1 }, update: {} });
}

async function main() {
  await base();
  await circleRename();
  if (demo) await demoData();
  else console.log(`APP_ENV=${env}: demo veriler eklenmedi.`);
  console.log("Seed tamamlandı.");
}

main().finally(() => db.$disconnect());
