# LA VIONNE — e-ticaret

*Her detay bir sanat.*

Onaylı tasarım `Lavionne-Modern-V9-Final.html` birebir uygulanmıştır (V9 CSS'i `src/styles/v9.css` içinde değiştirilmeden; eklemeler yalnızca `src/styles/app.css`). Gereksinimler: `Lavionne-Claude-Master-Prompt.md`.

**Yığın:** Next.js 16 (App Router, `src/proxy.ts`), TypeScript strict, PostgreSQL 16, Prisma 6, zod, sharp, nodemailer. Para birimi her yerde **kuruş (tamsayı)**, fiyatlar KDV dahil.

## Ortamlar

| Ortam | APP_ENV | Demo veri | Ödeme | Fatura | Arama motoru |
|---|---|---|---|---|---|
| Geliştirme | `development` | Evet (`isDemo`) | Test sağlayıcı | TEST (yasal değil) | Kapalı |
| Staging | `staging` | **Hayır** | Test sağlayıcı veya iyzico/PayTR **sandbox** | TEST | Kapalı + Basic Auth |
| Production | `production` | Hayır | Yalnızca doğrulanmış canlı sağlayıcı (mock kod düzeyinde kapalı) | Yalnızca gerçek entegratör | `ALLOW_INDEXING=true` ile açık |

Demo kayıtlar yalnızca `development`/`test` ortamında oluşturulur, `isDemo=true` ile işaretlenir, panelde **DEMO** etiketiyle görünür ve raporlara girmez. Test ödemeli siparişler `isTest=true` ile ayrılır.

## Kurulum (geliştirme)

```bash
cp .env.example .env            # değerleri doldurun
npm ci
npx prisma migrate dev          # şema + migration
npm run db:seed                 # temel veriler (+ yalnızca dev'de demo katalog)
npm run dev                     # http://localhost:3000
npm run worker                  # ayrı terminal: e-posta/SMS, fatura, rezervasyon süresi, iade kuyruğu
```

Geliştirme yöneticisi: `admin@lavionne.test` / `DEV_ADMIN_PASSWORD` (yoksa seed çıktısındaki varsayılan). Staging/production'da yönetici şu komutla oluşturulur (parola terminalde sorulur, en az 14 karakter; ilk girişte MFA kurulumu zorunlu):

```bash
npm run create-admin -- sahip@alanadi.com "Ad Soyad"
```

## Komutlar

| Komut | Ne yapar |
|---|---|
| `npm run build` | `prisma generate` + production build |
| `npm start` | Build'i çalıştırır |
| `npm run worker` | Kalıcı iş kuyruğu (FOR UPDATE SKIP LOCKED, üstel geri çekilme, DEAD kuyruğu) |
| `npm run db:migrate` | `prisma migrate deploy` (staging/production) |
| `npm run lint` · `npm run typecheck` | ESLint · TypeScript |
| `npm test` | Birim testleri |
| `TEST_DATABASE_URL=postgresql://…/lavionne_test npm run test:integration` | Birim + veritabanı entegrasyon testleri (adı `_test` ile bitmeyen veritabanında çalışmayı reddeder) |
| `BASE_URL=… DATABASE_URL=… npm run test:e2e` | Tarayıcı uçtan uca testleri (yönetim modülleri, satın alma→iade akışı, 7 ekran genişliği, çerez/erişilebilirlik) |

## Staging'e kurulum

1. PostgreSQL 16 oluşturun; tüm gizli değerleri hosting panelinin secrets alanına girin (`.env.example` listesi). **Gizli değerleri repoya koymayın.**
2. `APP_ENV=staging`, `SITE_URL=https://staging.…`, `STAGING_BASIC_AUTH=kullanici:parola`.
3. `docker compose up -d --build` (web + worker + migrate) veya platformda: build `npm ci && npm run build`, release `npm run db:migrate`, web `npm start`, worker `npm run worker`.
4. `npm run db:seed` (staging'de demo veri **oluşturmaz**), ardından `npm run create-admin`.
5. Sağlık kontrolü: `GET /api/health` (veritabanı + kuyruk durumu).
6. Ödeme sağlayıcısı webhook adresleri: `https://…/api/payments/iyzico/webhook`, PayTR bildirim URL'si: `https://…/api/payments/paytr/webhook`. Bu yollar Basic Auth dışında tutulur.

## Yedekleme, geri dönüş

- **Yedek:** günlük `pg_dump -Fc "$DATABASE_URL" > lavionne-$(date +%F).dump` (en az 14 gün saklayın) + medya klasörü/S3 sürümleme. Geri yükleme: `pg_restore --clean --no-owner -d "$DATABASE_URL" dosya.dump`. Ayda bir geri yükleme provası yapın.
- **Uygulama geri dönüşü:** önceki imaj etiketine dönün. Migration'lar ileri yönlüdür; yıkıcı şema değişikliği yapılmadan önce yedek alınır ve iki aşamalı (genişlet → taşı → daralt) uygulanır.
- **Kuyruk:** başarısız işler `Job` tablosunda `DEAD` olur; `/api/health` sayısını gösterir.

## Güvenlik özeti

Oturum belirteçleri veritabanında yalnızca SHA-256 özetiyle; çerezler `HttpOnly`, `SameSite` (yönetim `strict`), staging/production'da `Secure`. Yönetimde sunucu tarafı RBAC (6 rol), TOTP MFA (staging/production zorunlu), 5 hatalı girişte 15 dk kilit, tüm değişikliklerde denetim kaydı. Durum değiştiren API'lerde Origin kontrolü (CSRF), oran sınırlama, zod doğrulaması, IDOR korumalı sorgular. Kart verisi hiçbir zaman sunucuya gelmez/saklanmaz (iyzico/PayTR barındırılan ödeme sayfası). Yüklemeler sharp ile doğrulanır, EXIF silinir, SVG temizlenir. CSP, HSTS, X-Frame-Options, Referrer-Policy, Permissions-Policy başlıkları `src/proxy.ts` içinde.

## Belgeler

- [docs/ENTEGRASYONLAR.md](docs/ENTEGRASYONLAR.md) — bekleyen hesap/anahtar listesi
- [docs/YAYINA-ALMA.md](docs/YAYINA-ALMA.md) — production'a geçiş kontrol listesi
- [docs/TEST-RAPORU.md](docs/TEST-RAPORU.md) — test sonuçları ve bilinen sınırlar
