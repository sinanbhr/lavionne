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

## Geçiş komutu (staging kurulumu canlıya çevrilir)
1. Kodu güncelle: `cd /opt/lavionne/kod && sudo GIT_SSH_COMMAND="ssh -i /opt/lavionne/deploy_key" git pull --ff-only && sudo bash deploy/staging/kurulum.sh`
2. Hazırlık kontrolü (değişiklik yapmaz): `sudo docker exec lavionne-web npx tsx scripts/canli-kontrol.ts`
3. Geçiş: `sudo bash /opt/lavionne/kod/deploy/staging/canliya-gecis.sh` — yedek alır, test siparişlerini temizler, APP_ENV=production, şifre korumasını kaldırır, lavionne.com'u mağazaya, staging'i lavionne.com'a yönlendirir, gece yedeklemesini kurar.
4. PayTR panelinde bildirim URL'si: https://lavionne.com/api/payments/paytr/webhook
5. Geri alma: `sudo bash /opt/lavionne/kod/deploy/staging/geri-al.sh`
- Fatura: entegratör yokken canlıda **manuel mod** (sipariş ekranından PDF yükleme). Yedekler sunucuda /opt/lavionne/yedek — ayrıca sunucu dışına kopyalanmalı.
