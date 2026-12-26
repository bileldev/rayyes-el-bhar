// Petit Worker devant les fichiers statiques du site.
// Cloudflare limite chaque fichier statique à 25 Mo : l'APK Android (≈ 91 Mo) est donc
// découpé en morceaux dans public/apk/ et recollé ici à la volée, pour offrir un lien
// de téléchargement permanent : /download/rayyes-el-bhar.apk
// La page de téléchargement utilise le nom du build (/download/rayyes-ettrik-3.apk) : un nom neuf évite
// de rouvrir un ancien fichier déjà présent dans le téléphone. Toutes ces adresses donnent le dernier APK.
// Pour publier un nouvel APK : node scripts/split-apk.js chemin/vers/app.apk numéro-du-build
import { readCarteGrise } from './carte-grise.js';
import { push } from './push.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/carte-grise') return readCarteGrise(request, env);
    if (url.pathname.startsWith('/api/push/')) return push(request, env);
    if (/^\/download\/rayyes-[a-z0-9-]+\.apk$/.test(url.pathname)) {
      const res = await env.ASSETS.fetch(new URL('/apk/manifest.json', url));
      if (!res.ok) return new Response('APK introuvable', { status: 404 });
      const manifest = await res.json();
      const headers = {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': `attachment; filename="${manifest.file}"`,
        'Content-Length': String(manifest.size),
        'Cache-Control': 'no-store',
      };
      if (request.method === 'HEAD') return new Response(null, { headers });
      const { readable, writable } = new TransformStream();
      (async () => {
        try {
          for (const part of manifest.parts) {
            const r = await env.ASSETS.fetch(new URL(part, url));
            if (!r.ok || !r.body) throw new Error(`morceau manquant : ${part}`);
            await r.body.pipeTo(writable, { preventClose: true });
          }
          await writable.close();
        } catch (e) {
          await writable.abort(e);
        }
      })();
      return new Response(readable, { headers });
    }
    return env.ASSETS.fetch(request);
  },
};
