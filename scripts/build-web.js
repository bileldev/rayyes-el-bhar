// Construit la version web avec un numéro de version unique.
// L'app compare ce numéro avec /version.json pour se mettre à jour toute seule.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const buildId = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14);
const out = process.argv[2] || 'dist';
execSync(`npx expo export --platform web --output-dir ${out}`, {
  stdio: 'inherit',
  env: { ...process.env, EXPO_PUBLIC_BUILD_ID: buildId },
});
// Cloudflare Pages ignore les dossiers nommés node_modules : on renomme celui des assets
// (icônes d'expo-router, etc.) et on corrige les chemins dans les fichiers générés.
const nm = path.join(out, 'assets', 'node_modules');
if (fs.existsSync(nm)) {
  fs.renameSync(nm, path.join(out, 'assets', 'pkg'));
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  for (const f of walk(out).filter((f) => /\.(js|html|json|css)$/.test(f))) {
    const src = fs.readFileSync(f, 'utf8');
    const fixed = src.split('/assets/node_modules/').join('/assets/pkg/');
    if (fixed !== src) fs.writeFileSync(f, fixed);
  }
}
// Rend le site installable sur l'écran d'accueil (Android et iPhone).
const indexPath = path.join(out, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
if (!html.includes('rel="manifest"')) {
  html = html.replace('</head>', [
    '<link rel="manifest" href="/manifest.json" />',
    '<link rel="apple-touch-icon" href="/pwa-192.png" />',
    '<meta name="apple-mobile-web-app-capable" content="yes" />',
    '<meta name="mobile-web-app-capable" content="yes" />',
    '<meta name="apple-mobile-web-app-title" content="رَيِّس البحار" />',
    `<meta name="rayyes-build" content="${buildId}" />`,
    '</head>',
  ].join('\n'));
}
// Le numéro de version est lu dans la page (et non dans le JavaScript, que le cache de build peut réutiliser).
html = html.replace(/<meta name="rayyes-build" content="[^"]*" \/>/, `<meta name="rayyes-build" content="${buildId}" />`);
fs.writeFileSync(indexPath, html);
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ version: buildId }) + '\n');
console.log(`Version web ${buildId} prête dans ${out}/`);
