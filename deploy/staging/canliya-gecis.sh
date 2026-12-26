#!/usr/bin/env bash
# LA VIONNE: staging kurulumunu CANLIYA çevirir (aynı veritabanı; ürünler, ayarlar, panel bilgileri korunur).
# Yalnızca Sinan'ın onayıyla çalıştırılır.  Kullanım: sudo bash /opt/lavionne/kod/deploy/staging/canliya-gecis.sh
# PayTR mağaza onayı henüz gelmediyse: ... canliya-gecis.sh --paytr-onay-bekliyor  (site açılır, ödeme sayfası onay gelene kadar kapalı kalır)
# Geri almak için: sudo bash /opt/lavionne/kod/deploy/staging/geri-al.sh
set -euo pipefail
ROOT=/opt/lavionne; ENV=$ROOT/.env.staging; YEDEK=$ROOT/yedek; TS=$(date +%Y%m%d-%H%M%S)
COMPOSE="docker compose -f $ROOT/kod/deploy/staging/docker-compose.yml"
[ "$(id -u)" = 0 ] || { echo "sudo ile çalıştırın"; exit 1; }
mkdir -p "$YEDEK"; chmod 700 "$YEDEK"

echo "== 1/7 Hazırlık kontrolü"
BEKLE=0; if [ "${1:-}" = "--paytr-onay-bekliyor" ]; then BEKLE=1; fi
if ! docker exec -e PAYTR_ONAY_BEKLENIYOR=$BEKLE lavionne-web npx tsx scripts/canli-kontrol.ts; then
  echo "Kontrol geçmedi. Eksikleri panelden tamamlayıp tekrar çalıştırın."; exit 1; fi
echo
read -rp "Canlıya geçmek için büyük harflerle CANLI yazın: " OK
[ "$OK" = "CANLI" ] || { echo "Vazgeçildi."; exit 1; }

echo "== 2/7 Veritabanı yedeği"
docker exec lavionne-db-1 pg_dump -U lavionne lavionne_staging | gzip > "$YEDEK/once-canli-$TS.sql.gz"
cp "$ENV" "$YEDEK/env-once-canli-$TS"; chmod 600 "$YEDEK"/env-once-canli-*
echo "   $YEDEK/once-canli-$TS.sql.gz"

echo "== 3/7 Test siparişleri temizleniyor"
docker exec lavionne-web npx tsx scripts/test-verisini-temizle.ts --onay

echo "== 4/7 Ortam ayarları: production"
set_env() { if grep -q "^$1=" "$ENV"; then sed -i "s|^$1=.*|$1=$2|" "$ENV"; else echo "$1=$2" >> "$ENV"; fi; }
set_env APP_ENV production
set_env SITE_URL https://lavionne.com
set_env ALLOW_INDEXING true
sed -i 's|^STAGING_BASIC_AUTH=|# STAGING_BASIC_AUTH=|' "$ENV"

echo "== 5/7 Caddy: lavionne.com → mağaza, staging → lavionne.com"
CF=$(docker inspect itm-caddy-1 --format '{{range .Mounts}}{{if eq .Destination "/etc/caddy/Caddyfile"}}{{.Source}}{{end}}{{end}}')
[ -n "$CF" ] && [ -f "$CF" ] || { echo "Caddyfile bulunamadı"; exit 1; }
cp "$CF" "$YEDEK/Caddyfile-once-canli-$TS"; echo "$CF" > "$YEDEK/caddyfile-yolu"
python3 - "$CF" <<'PY'
import re, sys
p = sys.argv[1]; s = open(p).read(); orig = s
def block(head):
    m = re.search(r"(?m)^" + head + r"[^\n{]*\{", s)
    if not m: return None
    depth, i = 0, m.end() - 1
    while i < len(s):
        depth += s[i] == "{"; depth -= s[i] == "}"
        if depth == 0: return m.start(), i + 1
        i += 1
    return None
b = block(r"lavionne\.com")
if not b: sys.exit("lavionne.com bloğu yok")
s = s[:b[0]] + s[b[0]:b[1]].replace("lavionne-yakinda:80", "lavionne-web:3000") + s[b[1]:]
b = block(r"staging\.lavionne\.com")
if b: s = s[:b[0]] + "staging.lavionne.com {\n\tredir https://lavionne.com{uri} permanent\n}" + s[b[1]:]
if "lavionne-web:3000" not in s[block(r"lavionne\.com")[0]:block(r"lavionne\.com")[1]]: sys.exit("lavionne.com bloğu güncellenemedi")
open(p, "w").write(s)
PY
if ! docker exec itm-caddy-1 caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1; then
  cp "$YEDEK/Caddyfile-once-canli-$TS" "$CF"; echo "Caddy yapılandırması geçersiz; eski hâline döndürüldü."; exit 1; fi

echo "== 6/7 Uygulama yeniden başlatılıyor"
bash "$ROOT/kod/deploy/staging/kurulum.sh"
docker exec itm-caddy-1 caddy reload --config /etc/caddy/Caddyfile

echo "== 7/7 Otomatik yedekleme (her gece 03:30 veritabanı, pazar 04:00 görseller; 14 gün saklanır)"
cat > /etc/cron.d/lavionne-yedek <<'CRON'
SHELL=/bin/bash
30 3 * * * root docker exec lavionne-db-1 pg_dump -U lavionne lavionne_staging | gzip > /opt/lavionne/yedek/db-$(date +\%F).sql.gz && find /opt/lavionne/yedek -name 'db-*.sql.gz' -mtime +14 -delete
0 4 * * 0 root docker run --rm -v lavionne_medya:/m:ro -v /opt/lavionne/yedek:/y alpine tar czf /y/medya-$(date +\%F).tgz -C /m . && find /opt/lavionne/yedek -name 'medya-*.tgz' -mtime +30 -delete
CRON
chmod 644 /etc/cron.d/lavionne-yedek

echo
echo "CANLI: https://lavionne.com"
echo "PayTR paneli → Ayarlar → Bildirim URL: https://lavionne.com/api/payments/paytr/webhook"
if [ "$BEKLE" = 1 ]; then echo "ÖNEMLİ: Ödeme sayfası kapalı. PayTR onay e-postası gelince panelde Entegrasyon bilgileri → PayTR → Mod: Canlı yapın."; fi
echo "Geri almak için: sudo bash $ROOT/kod/deploy/staging/geri-al.sh"
