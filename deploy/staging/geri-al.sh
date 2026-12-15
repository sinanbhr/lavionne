#!/usr/bin/env bash
# Canlıya geçişi geri alır: Caddy ve ortam ayarlarını son yedekten döndürür (lavionne.com tekrar "çok yakında").
# Veritabanı geri yüklenmez; gerekirse yedek: /opt/lavionne/yedek/once-canli-*.sql.gz
set -euo pipefail
ROOT=/opt/lavionne; YEDEK=$ROOT/yedek
[ "$(id -u)" = 0 ] || { echo "sudo ile çalıştırın"; exit 1; }
CF=$(cat "$YEDEK/caddyfile-yolu"); C=$(ls -t "$YEDEK"/Caddyfile-once-canli-* | head -1); E=$(ls -t "$YEDEK"/env-once-canli-* | head -1)
cp "$C" "$CF"; cp "$E" "$ROOT/.env.staging"; chmod 600 "$ROOT/.env.staging"
docker exec itm-caddy-1 caddy reload --config /etc/caddy/Caddyfile
bash "$ROOT/kod/deploy/staging/kurulum.sh"
echo "Geri alındı: lavionne.com 'çok yakında' sayfasında, staging şifreli."
