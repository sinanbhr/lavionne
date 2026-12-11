# La Vionne – "Çok yakında" sayfası

Ana mağaza staging'de hazırlanırken lavionne.com'da gösterilen statik tanıtım sayfası.

- `site/` yayına giden dosyalar (statik; sunucuda `lavionne-yakinda` konteyneri bunları servis eder).
- `kaynak/main.js` 3D sahnenin kaynağı (three.js 0.187). Derleme:
  `npm i three@0.187.0 esbuild && npx esbuild main.js --bundle --minify --format=esm --target=es2020 --outfile=../site/app.js`

Sunucuda güncelleme: `sudo GIT_SSH_COMMAND="ssh -i /opt/lavionne/deploy_key -o IdentitiesOnly=yes" git -C /opt/lavionne/cok-yakinda pull`
