# Entegrasyon gereksinimleri

Kod adaptörleri hazır; aşağıdakiler **hesap bilgisi gelene kadar test/manuel modda** çalışır.

## Bilgiler nereye girilir
Yönetim → Yetkiler ve ayarlar → **Bilgileri gir / düzenle** (`/admin/yetkiler/entegrasyonlar`): SMTP, PayTR, iyzico, Netgsm, GA4 gizli anahtarı, Google Ads bağlantı anahtarı, S3/R2.
- Veritabanında AES-256-GCM ile şifreli saklanır (anahtar sunucudaki `SESSION_SECRET`'ten türetilir; bu değer değişirse bilgiler yeniden girilmelidir). Her değer alan adına bağlıdır; başka alana taşınırsa çözülmez.
- Yalnızca **işletme sahibi** değiştirebilir; her kayıtta Authenticator'daki 6 haneli kod istenir (10 dakikada en fazla 6 deneme).
- Parolalar/gizli anahtarlar sayfaya bir daha yazdırılmaz (yalnızca "Kayıtlı ••••ab"); boş bırakılan gizli alan değişmez, "Paneldeki değeri sil" ile silinir.
- Denetim kaydına yalnızca değişen alan adları yazılır, değerler yazılmaz.
- Panel değeri, sunucu ortam değişkeninden önce gelir; panelde boşsa `.env` değeri kullanılır. Web ve iş kuyruğu 15 sn içinde yeni değeri görür.
- SMTP varsayılanı şifreli (465 SSL / 587 STARTTLS zorunlu, sertifika doğrulanır). İsimTescil HybridMail (smtp.lavionne.com, 93.89.226.86) 2026-12-12 itibarıyla TLS sunmuyor (587 ve 465 düz metin, yalnızca AUTH LOGIN); bu yüzden "Şifreleme: Şifresiz" seçeneği eklendi — ayrı onay kutusu ister, panelde kırmızı uyarı gösterir. Production öncesi TLS destekli işlem e-postası servisine geçilmesi önerilir.
- Test: SMTP için "Test e-postası gönder", Netgsm için bakiye sorgusu (SMS göndermez). PayTR canlı moda geçiş ayrıca onay kutusu ister.


| Entegrasyon | Şu anki durum | Gerekenler (sizden) |
|---|---|---|
| **Ödeme: PayTR (seçildi)** | Varsayılan sağlayıcı. iFrame token ve bildirim hash'i [resmî belgelerle](https://dev.paytr.com/en/iframe-api) karşılaştırılıp testlendi; tekrar bildirimler tek işlenir, `payment_amount` sipariş tutarıyla karşılaştırılır. Gerçek mağaza hesabıyla henüz denenmedi. | Merchant ID / key / salt (sunucu ortamına); PayTR panelinde Bildirim URL: `https://<staging-alan-adı>/api/payments/paytr/webhook` |
| **Ödeme: iyzico** (yedek) | Adaptör hazır (Checkout Form, IYZWSv2 imza, imzalı webhook, sonucu sağlayıcıdan ikinci kez doğrulama). Gerçek hesapla test edilmedi. | Sandbox API key + secret key; sonra canlı anahtarlar; webhook URL'sinin iyzico panelinde tanımlanması |
| **e-Arşiv / e-Fatura** | Yalnızca **TEST** sağlayıcı (belgeler "yasal değil" olarak işaretli; production'da çalışmayı reddeder) | Entegratör seçimi (ör. Foriba/Sovos, Uyumsoft, Logo, Paraşüt, Kolaysoft…), API bilgileri, mali müşavirin KDV ve fatura kurgusu onayı |
| **Kargo** | Manuel: takip no elle, firma takip linki otomatik; durum güncellemeleri panelden | Firma seçimi (Yurtiçi/Aras/MNG/PTT/Sürat…) ve API erişimi |
| **E-posta (SMTP)** | Kuyruk + 18 Türkçe şablon hazır; SMTP yokken "Test kaydı" | SMTP sağlayıcı, gönderici adres; alan adında SPF, DKIM, DMARC |
| **SMS (Netgsm)** | Adaptör hazır | Netgsm kullanıcı kodu/parola, onaylı SMS başlığı |
| **İYS** | Bülten çift onaylı; İYS senkronu yok | İYS hesabı (ticari ileti göndermeden önce zorunlu) |
| **Google Search Console** | Doğrulama meta etiketi alanı hazır; sitemap index hazır | Doğrulama kodu; Search Analytics için Google hesabı + OAuth onayı |
| **GA4 / GTM** | Yalnızca analitik çerez onayıyla yüklenir; e-ticaret olayları (view_item, add_to_cart, begin_checkout, purchase) | Ölçüm kimliği (G-…) / GTM kimliği |
| **Merchant Center** | Ürün feed'i: `/feeds/merchant.xml` (her istekte veritabanından, 1 saat önbellek; varyant, indirim, stok, kargo, GTIN). Content API ile anlık gönderim yok | Merchant Center hesabı, feed kaydı (günlük/saatlik çekme) |
| **Google Ads dönüşümü** | Tarayıcı: pazarlama çerez onayıyla, ödeme onaylı sonuç sayfasında sipariş no ile `conversion` olayı. Sunucu: PayTR ile doğrulanmış, gclid'li gerçek siparişlerin çevrimdışı dönüşüm CSV'si (iade düşülmüş değer) — panelden indirme veya `ADS_EXPORT_TOKEN` ile `/api/ads/donusumler?anahtar=…` zamanlanmış yükleme | SEO yönetimi: dönüşüm kimliği (AW-…), etiket, çevrimdışı dönüşüm adı; sunucuya `ADS_EXPORT_TOKEN` (isteğe bağlı) |
| **GA4 sunucu taraflı satış** | PayTR onayından sonra Measurement Protocol ile `purchase` (yalnızca analitik onayı veren müşterinin `_ga` kimliğiyle; gönderilince tarayıcıdan tekrar gönderilmez) | Sunucuya `GA4_API_SECRET` + SEO yönetiminde GA4 kimliği |
| **Reklam kaynağı ve kârlılık** | UTM/gclid/yönlendiren site çerez onayıyla siparişe yazılır; Yönetim → Reklam ve kârlılık: kanal/kampanya bazında sipariş, ciro, reklam harcaması (elle), ROAS, maliyet ve kâr | Google Ads/Meta harcamalarının otomatik çekilmesi için reklam hesabı API erişimi (şimdilik elle giriş) |
| **Medya depolama** | Yerel disk (staging için yeterli) | Production için S3/R2 bucket önerilir |
| **Hosting + alan adı** | Docker imajı ve compose hazır | Hosting seçimi, staging alt alan adı, PostgreSQL |
| **Yasal metinler** | KVKK, çerez, gizlilik, mesafeli satış, ön bilgilendirme, teslimat-iade, ticari ileti metinleri **taslak** ve noindex | Avukat/KVKK danışmanı onayı, şirket bilgileri (unvan, MERSİS, VKN, adres, KEP) |


## Google Search Console doğrulaması ve OAuth

- **Alan adı mülkü** (`sc-domain:lavionne.com`) DNS kaydı (TXT/CNAME) ile doğrulanır; HTML meta kodu **gerekmez**. SEO yönetimi → Google Search Console bölümünde yöntem "DNS / CNAME" seçilir, meta content boş bırakılabilir.
- **Elle bildirim**: Search Console'da "Sahiplik doğrulandı" görüldüyse "Doğrulandı olarak elle bildir". Panelde "Elle bildirildi · API ile teyit edilmedi" olarak ayrı gösterilir.
- **API teyidi** (kesin): Google Cloud → API'ler ve Hizmetler → "Google Search Console API" etkinleştirilir → OAuth istemci kimliği (Web uygulaması) oluşturulur, yetkili yönlendirme adresi `https://staging.lavionne.com/admin/seo/google/donus` (canlıda `https://lavionne.com/admin/seo/google/donus`). İstemci kimliği ve gizli anahtar Yetkiler ve ayarlar → Entegrasyon bilgileri → Google Search Console alanlarına girilir. SEO yönetimi → "Google ile bağlan" (yalnızca işletme sahibi). Kapsam salt okunur: `webmasters.readonly`.
- Sonuç Search Console API `sites.list` yanıtındaki izin düzeyinden okunur: `siteOwner` = doğrulanmış sahip (yeşil), `siteFullUser`/`siteRestrictedUser` = erişim var ama sahip değil (uyarı), mülk listede yoksa kırmızı.
