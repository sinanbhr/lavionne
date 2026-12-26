# Test raporu — 11 Aralık 2026 (geliştirme ortamı, yerel PostgreSQL 16)

| Kontrol | Sonuç |
|---|---|
| TypeScript (`tsc --noEmit`, strict) | Temiz |
| ESLint (next + typescript + react-hooks) | 0 hata |
| Production build (`next build`) | Başarılı |
| Birim testleri (fiyat, para, slug, şifre/TOTP/AES, SVG temizleme, CSV, şablon, durum makineleri, iyzico fiyat biçimi, PayTR token/bildirim hash'i) + trafik kaynağı + sipariş kuyruğu + ürün/stok + SMTP şifreleme + e-posta düzeni | 43 / 43 geçti |
| Veritabanı entegrasyon testleri (PayTR bildirimi, reklam kaynağı, GA4/Ads dönüşümü, kârlılık dahil) (+ şifreli entegrasyon bilgileri) | 21 / 21 geçti |
| Tarayıcı E2E: 20 yönetim modülü | 20 / 20 açılıyor, konsol hatası yok, yatay taşma yok |
| Tarayıcı E2E: satın alma akışı | Geçti (aşağıda) |
| Duyarlı tasarım: 320, 375, 390, 430, 768, 1024, 1440 px × 13 mağaza sayfası | Taşma yok, konsol hatası yok |
| Çerez / erişilebilirlik | Geçti (aşağıda) |

## Entegrasyon testleri
Sipariş stok rezervasyonu ve idempotency · eşzamanlı son ürün (aşırı satış yok) · duraklatılmış müşteri sipariş veremez · imzalı webhook onayı, aynı/yeni olayla tekrar → tek stok düşümü, tek fatura işi · geçersiz imza reddi · başarısız ödemede stok tekrar deneme süresince tutulur, süre dolunca bırakılır · iptal → stok ve kupon kullanımı geri alınır · kupon limiti ödeme bekleyen siparişleri sayar · teslimatta puan, kısmi + tam iadede stok/puan/durum · geçersiz durum geçişi reddi · 301 zinciri ve döngü önleme.

## Kurumsal e-postalar ve kargo etiketi (tarayıcı, 12 Aralık 2026)
Onaylanan tasarım 19 e-postaya uygulandı (tablo tabanlı, satır içi stil; Gmail/telefon uyumlu). Önizleme: 8 şablon 200, yer tutucu kalmadı, kırık görsel yok, 390 px taşma yok, anonim önizleme 401. Kargo etiketi: listeden 2 sipariş toplu → 2 etiket, Code128 barkod + QR, PDF 2 sayfa 100×150 mm; A4 seçeneği; sipariş sayfasında bağlantı; yazdırma denetim kaydına yazılıyor. Sipariş akışı ve sipariş ekranı E2E tekrar geçti.

## Entegrasyon bilgileri (tarayıcı, 12 Aralık 2026)
Geçersiz SMTP sunucusu reddedildi · SMTP kaydı (5 alan, şifreli) · parola sayfa HTML'inde yok, yalnızca "Kayıtlı ••••77" · boş parola ile tekrar kayıt parolayı korur · ulaşılamayan sunucuda anlaşılır hata · PayTR canlı mod onaysız reddedildi, test modunda kaydedildi · Ads bağlantı anahtarı üretildi, bağlantı 200 · genel ayarlar tablosu "Tanımlı" gösteriyor · denetim kaydında değer yok · 390 px taşma yok · konsol hatası yok. Veritabanı testleri: düz metin veritabanında yok, panel > ortam değişkeni önceliği, alan değiştirme saldırısı çözülmüyor, PayTR panel bilgileriyle "yapılandırılmış".

## Ürünler ve stok (tarayıcı, 12 Aralık 2026)
Durum ve stok sekmeleri (Yayında, Taslak, Kritik, Tükendi, Arşiv) · listeden hızlı stok girişi (+5, hareket kaydı) · toplu öne çıkarma · görselsiz ürünün toplu yayını reddediliyor · tarihsiz zamanlanmış yayın reddediliyor · sağ sütundaki yayın/SEO alanları kaydediliyor · ürün kopyalama (taslak, stok 0, yeni SKU) · toplu sayım (2 SKU) · bilinmeyen SKU'da hiçbir stok değişmiyor · stok ve satış sıralaması · 390/768 px'te taşma yok.

## Sipariş operasyonu ve canlı bildirim (tarayıcı, 12 Aralık 2026)
Durum sekmeleri ve sayaçlar · varsayılan "İşlem bekleyen" (en eski üstte) · panel açıkken ödemesi onaylanan sipariş 15 sn içinde ekran bildirimi + menü sayacı · listeden tek tıkla "Hazırlamaya al" · toplu hazırlamaya alma · detayda adım çubuğu, "Kargoya ver ve müşteriye bildir" (kargo e-postası kuyruğa), "Teslim edildi olarak işaretle" · fiyatsız paketleme fişi (2 sipariş) · 390 ve 768 px'te taşma yok · anonim akış isteği 401. Ayrıca yönetim panelinin mobilde menüyü yanda tuttuğu (içeriği daralttığı) hata düzeltildi; V9'daki gibi menü üstte.

## Reklam ve kârlılık (tarayıcı + entegrasyon)
UTM + gclid ile gelişte rıza öncesi çerez yazılmıyor, "Kabul et" sonrası `lv_kaynak` yazılıyor, sonraki doğrudan ziyaret kaynağı silmiyor, "Reddet" seçende hiç yazılmıyor · siparişe kaynak, kanal, gclid ve sipariş anındaki maliyet kaydediliyor · ödeme onayında mağaza sahibine bildirim kuyruğa alınıyor · GA4 Measurement Protocol yapılandırılmadan gönderilmiyor, yapılandırılınca bir kez gönderiliyor, rızasız siparişte iş açılmıyor · Ads CSV'si test siparişlerini almıyor ve iadeyi düşüyor · reklam harcaması ekle/sil, kâr ve ROAS hesapları · hatalı Ads kimliği reddediliyor.

## Uçtan uca akış (tarayıcı + gerçek API + worker)
Kayıt → yanlış kod reddi → e-posta doğrulama → sepete ekleme → ödeme sayfası → sipariş (aynı idempotency anahtarıyla ikinci istek aynı siparişi ve aynı ödeme oturumunu döndürür) → test 3DS sayfası → başarılı ödeme → tekrar webhook (stok değişmez) → TEST faturası + e-postalar kuyrukta → başka müşteri siparişi açamaz (404) → yönetimden hazırlanıyor, kargo + takip no, yolda, teslim → puan kazanıldı → doğrulanmış yorum (ikinci yorum 409) → moderasyonla yayın → ürün sayfasında AggregateRating → kısmi iade (stok, puan, iade faturası) → hesap askıya alma (oturum kapanır, giriş reddedilir) → yeniden aktifleştirme → anonim yönetim/ödeme istekleri 401, farklı Origin'den POST 403.

## Çerez ve erişilebilirlik
Reddet / Tercihler / Kabul düğmeleri eşit boyut ve görünümde · reddetmede GA isteği 0 · tercih sürümüyle çereze yazılıyor · karşılama pop-up'ı çerez bandıyla aynı anda açılmıyor, Escape ile kapanıyor · sepet çekmecesi: odak içeride kalıyor (15 Tab), sayfa kaydırma kilitli, Escape kapatıyor ve odak Sepet düğmesine dönüyor · sepet +/− düğmeleri 44×44 px.

## Bu turda bulunup düzeltilen hatalar
1. Aynı idempotency anahtarıyla tekrar gelen ödeme isteği yeni bir ödeme oturumu açıyordu → bekleyen oturum yeniden kullanılıyor.
2. Kupon limiti yalnızca onaylı ödemelerde sayılıyordu (eşzamanlı siparişlerde aşılabilirdi) → sipariş oluştururken kupon satırı kilitlenip bekleyen siparişler de sayılıyor.
3. Kısmi iadeden sonra tam iadede puan iki kez düşülüyordu (bakiye eksiye iniyordu) → önceki ters işlemler düşülüyor, bakiye eksiye inmiyor.
4. Personel indirimi aylık limiti kupon indirimini de sayıyordu → yalnızca personel indirimi sayılıyor.
5. Sepet sayfasında +/− düğmeleri 21 px idi → 44 px.

## Test edilmeyenler / bilinen sınırlar
- iyzico, PayTR, e-fatura entegratörü, SMTP, Netgsm, kargo API'leri **gerçek hesapla test edilmedi** (hesap bilgisi yok). iyzico ve PayTR imza formülleri resmî belgelere göre yazıldı ve testlendi (PayTR: token + bildirim hash'i, tekrar bildirim, tutar uyuşmazlığı).
- Docker imajı bu ortamda derlenmedi (Docker yok); `npm run build` ve `npm start` yolu doğrulandı.
- CSP, Next.js satır içi betikleri nedeniyle `'unsafe-inline'` içeriyor; nonce tabanlı sıkı CSP sonraki iyileştirme.
- Yorum hatırlatma, terk edilen sepet, doğum günü, stok geldi bildirimleri için şablonlar var ama otomatik tetikleyicileri (zamanlanmış işler) henüz yazılmadı.
- Search Console Search Analytics (OAuth) verisinin panele çekilmesi Google hesabı gelince yapılacak.
- Mobil Safari / gerçek cihaz testi yapılmadı (Chromium ile 7 genişlik).
