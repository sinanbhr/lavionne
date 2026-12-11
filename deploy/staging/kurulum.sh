#!/usr/bin/env bash
# LA VIONNE staging kurulumu (ITM sunucusu). Tekrar çalıştırılabilir; mevcut gizli değerleri değiştirmez.
# Kullanım: sudo bash /opt/lavionne/kod/deploy/staging/kurulum.sh
set -euo pipefail
ROOT=/opt/lavionne; ENV=$ROOT/.env.staging; COMPOSE="docker compose -f $ROOT/kod/deploy/staging/docker-compose.yml"
rnd() { openssl rand -base64 48 | tr -dc 'A-Za-z0-9' | head -c "$1"; }

if [ ! -f "$ENV" ]; then
  echo "== Gizli değerler oluşturuluyor ($ENV)"
  read -rp "Staging giriş kullanıcı adı [lavionne]: " BU; BU=${BU:-lavionne}
  read -rsp "Staging giriş parolası (en az 12 karakter): " BP; echo
  [ ${#BP} -ge 12 ] || { echo "Parola çok kısa"; exit 1; }
  BP=${BP//\$/\$\$}  # compose env_file içinde $ kaçışı
  PGPW=$(rnd 32)
  umask 077
  cat > "$ENV" <<EOV
APP_ENV=staging
NODE_ENV=production
SITE_URL=https://staging.lavionne.com
ALLOW_INDEXING=false
STAGING_BASIC_AUTH=$BU:$BP
SESSION_SECRET=$(rnd 64)
MOCK_WEBHOOK_SECRET=$(rnd 40)
POSTGRES_PASSWORD=$PGPW
DATABASE_URL=postgresql://lavionne:$PGPW@db:5432/lavionne_staging
# PayTR (Mağaza paneli → Bilgi): doldurduktan sonra: sudo bash $ROOT/kod/deploy/staging/kurulum.sh
PAYTR_MERCHANT_ID=
PAYTR_MERCHANT_KEY=
PAYTR_MERCHANT_SALT=
PAYTR_TEST_MODE=1
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
MAIL_FROM=
NETGSM_USERCODE=
NETGSM_PASSWORD=
NETGSM_HEADER=
EOV
  chmod 600 "$ENV"
fi

echo "== İmaj derleniyor (birkaç dakika sürebilir)"
$COMPOSE build web
echo "== Başlatılıyor"
$COMPOSE up -d
echo "== Temel veriler (demo veri staging'de OLUŞTURULMAZ)"
$COMPOSE exec -T web npx tsx prisma/seed.ts
echo "== Sağlık kontrolü"
for i in $(seq 1 30); do
  if docker exec lavionne-web node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>r.json()).then(j=>{console.log(JSON.stringify(j));process.exit(j.status==='ok'?0:1)}).catch(()=>process.exit(1))"; then
    echo "Hazır."; exit 0; fi; sleep 2; done
echo "Sağlık kontrolü geçmedi: $COMPOSE logs --tail 80 web"; exit 1
