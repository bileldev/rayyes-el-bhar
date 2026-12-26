// Notifications du téléphone pour le site installé sur l'écran d'accueil (iPhone surtout).
//
// GET  /api/push/key  → la clé publique, que l'app utilise pour s'abonner.
// POST /api/push/send → { job } : la base prépare un envoi et n'en donne que le numéro. Le Worker
//   lit l'envoi dans la base (une seule fois), le chiffre pour chaque appareil et l'envoie.
//   Sans numéro valable, l'appel ne fait rien.
//
// La clé privée est le secret VAPID_JWK du Worker. Elle n'est jamais dans le dépôt ni dans la base.
const SITE = 'https://rayyes-el-bhar.tutorkoda.workers.dev';
// La même liste existe dans register_web_push (migration 0010).
const HOSTS = /^https:\/\/(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)\//;
const enc = new TextEncoder();

const toB64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};

const publicKeyOf = (jwk) => toB64(join(new Uint8Array([4]), fromB64(jwk.x), fromB64(jwk.y)));

/** Le jeton signé qui prouve au service push que l'envoi vient de nous (RFC 8292). */
export async function vapidHeader(endpoint, jwk, now = Date.now()) {
  const part = (o) => toB64(enc.encode(JSON.stringify(o)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: SITE })}`;
  const { kty, crv, x, y, d } = jwk;
  const key = await crypto.subtle.importKey('jwk', { kty, crv, x, y, d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned));
  return `vapid t=${unsigned}.${toB64(sig)}, k=${publicKeyOf(jwk)}`;
}

async function hkdf(salt, secret, info, length) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** Chiffre le message pour un seul appareil (RFC 8291, aes128gcm). */
export async function encrypt(text, p256dh, auth) {
  const theirRaw = fromB64(p256dh);
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  const their = await crypto.subtle.importKey('raw', theirRaw, curve, false, []);
  const mine = await crypto.subtle.generateKey(curve, true, ['deriveBits']);
  const mineRaw = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: their }, mine.privateKey, 256));
  const secret = await hkdf(fromB64(auth), shared, join(enc.encode('WebPush: info\0'), theirRaw, mineRaw), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const aes = await crypto.subtle.importKey('raw', await hkdf(salt, secret, enc.encode('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, secret, enc.encode('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aes, join(enc.encode(text), new Uint8Array([2]))));
  // En-tête : sel, taille d'enregistrement (4096), longueur de clé (65), clé.
  return join(salt, new Uint8Array([0, 0, 16, 0, 65]), mineRaw, body);
}

/** Envoie à un appareil. Renvoie false si l'appareil n'existe plus. */
async function sendOne(sub, text, jwk) {
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidHeader(sub.endpoint, jwk),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: '86400',
      Urgency: 'high',
    },
    body: await encrypt(text, sub.p256dh, sub.auth),
  });
  if (!res.ok) console.error('push', new URL(sub.endpoint).host, res.status, (await res.text()).slice(0, 200));
  return res.status !== 404 && res.status !== 410;
}

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function push(request, env) {
  const { pathname } = new URL(request.url);
  const jwk = env.VAPID_JWK ? JSON.parse(env.VAPID_JWK) : null;
  if (pathname === '/api/push/key' && request.method === 'GET') return json({ key: jwk && publicKeyOf(jwk) });
  if (pathname !== '/api/push/send' || request.method !== 'POST') return json({ error: 'not_found' }, 404);
  if (!jwk) return json({ error: 'no_key' }, 503);

  const { job } = await request.json().catch(() => ({}));
  if (!/^[0-9a-f-]{36}$/.test(job ?? '')) return json({ error: 'bad_job' }, 400);
  const rpc = (name, args) => fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const res = await rpc('take_push_job', { job });
  const todo = res.ok ? await res.json() : null;
  if (!todo) return json({ error: 'no_job' }, 404);

  const text = JSON.stringify(todo.message);
  const gone = [];
  await Promise.all(todo.devices.filter((d) => HOSTS.test(d.endpoint)).map(async (d) => {
    try {
      if (!(await sendOne(d, text, jwk))) gone.push(d.endpoint);
    } catch (e) {
      console.error('push', String(e?.message ?? e).slice(0, 200));
    }
  }));
  await rpc('finish_push_job', { job, gone });
  return json({ ok: true });
}
