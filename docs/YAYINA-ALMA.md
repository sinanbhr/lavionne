# Production'a geçiş kontrol listesi

Production'a geçiş **Sinan'ın açık onayı** olmadan yapılmaz.

## Ödeme ve fatura (onay şartı)
- [ ] iyzico/PayTR sandbox'ta: başarılı, başarısız, 3DS iptal, tekrar eden webhook, kısmi/tam iade senaryoları geçti
- [ ] Canlı anahtarlar production secrets'a girildi, panelden sağlayıcı seçildi; küçük tutarlı canlı ödeme + iade denendi
- [ ] e-Arşiv/e-Fatura entegratörü sandbox'ta bireysel ve kurumsal fatura + iade faturası kesti
- [ ] Mali müşavir KDV oranlarını ve fatura kurgusunu onayladı (panelde işaretli)

## Hukuk
- [ ] Tüm yasal metinler avukat onaylı; panelde "taslak" işareti kaldırıldı, sürüm adı verildi
- [ ] Şirket bilgileri (unvan, MERSİS, VKN, adres, KEP) girildi
- [ ] İYS kaydı yapıldı

## Altyapı
- [ ] `APP_ENV=production`, güçlü `SESSION_SECRET`, `SITE_URL` HTTPS alan adı
- [ ] Veritabanı yedekleri otomatik, geri yükleme provası yapıldı
- [ ] Worker süreci çalışıyor; `/api/health` izleniyor (uptime monitörü)
- [ ] SMTP + SPF/DKIM/DMARC doğrulandı; test e-postası spam'e düşmüyor
- [ ] Tüm yönetici hesaplarında MFA açık; dev hesapları yok
- [ ] Production veritabanında `isDemo=true` kayıt yok

## SEO
- [ ] `ALLOW_INDEXING=true` yalnızca son kontrolden sonra
- [ ] Search Console doğrulandı, `sitemap.xml` gönderildi
- [ ] GA4 olayları test edildi (onay verilmeden hiçbir istek gitmiyor)
- [ ] Eski siteden gelen URL'ler için 301'ler SEO modülünde tanımlı
- [ ] Merchant Center feed'i hatasız
