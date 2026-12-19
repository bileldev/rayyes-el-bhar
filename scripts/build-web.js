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
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ version: buildId }) + '\n');
console.log(`Version web ${buildId} prête dans ${out}/`);
