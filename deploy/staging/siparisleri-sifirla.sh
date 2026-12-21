#!/usr/bin/env bash
# LA VIONNE: gerçek satışa başlamadan önce TÜM deneme siparişlerini, iadeleri, faturaları ve
# gönderilemeyen e-posta/SMS kayıtlarını siler; stok, kupon ve puanları geri alır; sipariş no LV-100001'den başlar.
# Ürünler, kategoriler, müşteri hesapları ve tüm ayarlar korunur. Önce veritabanı yedeği alınır.
# Kullanım: sudo bash /opt/lavionne/kod/deploy/staging/siparisleri-sifirla.sh
set -euo pipefail
ROOT=/opt/lavionne; YEDEK=$ROOT/yedek; TS=$(date +%Y%m%d-%H%M%S)
[ "$(id -u)" = 0 ] || { echo "sudo ile çalıştırın"; exit 1; }
mkdir -p "$YEDEK"; chmod 700 "$YEDEK"

echo "== 1/3 Silinecekler (önizleme)"
docker exec lavionne-web npx tsx scripts/test-verisini-temizle.ts --tumu
echo
read -rp "Hepsini silmek için büyük harflerle SIFIRLA yazın: " OK
[ "$OK" = "SIFIRLA" ] || { echo "Vazgeçildi, hiçbir şey silinmedi."; exit 1; }

echo "== 2/3 Veritabanı yedeği"
docker exec lavionne-db-1 pg_dump -U lavionne lavionne_staging | gzip > "$YEDEK/once-sifirlama-$TS.sql.gz"
echo "   $YEDEK/once-sifirlama-$TS.sql.gz"

echo "== 3/3 Siliniyor"
docker exec lavionne-web npx tsx scripts/test-verisini-temizle.ts --tumu --onay
echo "Tamam. Panelde Genel bakış, Siparişler ve Finans sıfırlandı."
