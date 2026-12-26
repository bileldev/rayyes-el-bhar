// Découpe un APK en morceaux de 20 Mo dans public/apk/ (limite Cloudflare : 25 Mo par fichier)
// et écrit public/apk/manifest.json. Le Worker (worker/index.js) les recolle pour
// servir /download/rayyes-ettrik-<build>.apk.
// Usage : node scripts/split-apk.js chemin/vers/app.apk <numéro du build Expo> [version]
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const src = process.argv[2];
const build = process.argv[3];
if (!src || !/^\d+$/.test(build ?? '')) { console.error('Usage : node scripts/split-apk.js app.apk <numéro du build> [version]'); process.exit(1); }
const version = process.argv[4] || require('../app.json').expo.version;
const dir = path.join(__dirname, '..', 'public', 'apk');
const name = 'rayyes-el-bhar.apk';
const CHUNK = 20 * 1024 * 1024;

fs.mkdirSync(dir, { recursive: true });
for (const f of fs.readdirSync(dir)) if (f.startsWith(name + '.part')) fs.unlinkSync(path.join(dir, f));
const data = fs.readFileSync(src);
const parts = [];
for (let i = 0; i * CHUNK < data.length; i++) {
  const file = `${name}.part${i}`;
  fs.writeFileSync(path.join(dir, file), data.subarray(i * CHUNK, (i + 1) * CHUNK));
  parts.push(`/apk/${file}`);
}
const manifest = {
  file: `rayyes-ettrik-${build}.apk`,
  date: new Date().toISOString().slice(0, 10),
  version,
  size: data.length,
  sha256: crypto.createHash('sha256').update(data).digest('hex'),
  parts,
};
fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`${parts.length} morceaux écrits, ${(data.length / 1048576).toFixed(1)} Mo, version ${version}`);
