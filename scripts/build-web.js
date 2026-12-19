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
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ version: buildId }) + '\n');
console.log(`Version web ${buildId} prête dans ${out}/`);
