// Lecture d'une carte grise : POST /api/carte-grise
// Corps : la photo en data URI (text/plain). En-tête : le jeton de connexion de l'app.
// La photo est lue par un modèle de Workers AI (quota gratuit par jour), jamais enregistrée.
// Le nom, la CIN et l'adresse du propriétaire ne sont ni demandés ni renvoyés.
const MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct';
const MAX_CHARS = 7_000_000; // ≈ 5 Mo de photo

const nullable = (type) => ({ type: [type, 'null'] });
const schema = {
  type: 'object',
  properties: {
    immatriculation: nullable('string'),
    genre: nullable('string'),
    carrosserie: nullable('string'),
    constructeur: nullable('string'),
    type_commercial: nullable('string'),
    charge_utile_kg: nullable('number'),
  },
  required: ['immatriculation', 'genre', 'carrosserie', 'constructeur', 'type_commercial', 'charge_utile_kg'],
};
const prompt = `Voici la photo d'une carte grise tunisienne (français et arabe).
Recopie seulement ce qui est écrit sur la photo. Mets null si l'information est absente ou illisible, ne devine jamais.
Ne donne ni le nom, ni la CIN, ni l'adresse du propriétaire.
- immatriculation : deux nombres séparés par « تونس », de gauche à droite, sous la forme « 123 TUN 4567 »
- genre : par exemple camionnette, camion, tracteur routier, voiture particulière
- carrosserie, constructeur (marque), type_commercial (modèle)
- charge_utile_kg : la charge utile en kilogrammes, pas le poids total
Réponds en JSON.`;

const text = (v, max = 60) => {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && !/^(null|n\/a|néant|-+)$/i.test(s) ? s.slice(0, max) : null;
};

/** « 4321 تونس 185 » ou « 185TU4321 » → « 185 TUN 4321 ». La série (3 chiffres au plus) vient en premier. */
export function normalizePlate(raw) {
  const s = text(raw, 30);
  if (!s) return null;
  const m = s.match(/(\d{1,4})\s*(?:تونس|TUNISIE|TUNIS|TUN|TU)\s*(\d{1,4})/i);
  if (!m) return s.toUpperCase();
  const [a, b] = m[1].length > 3 ? [m[2], m[1]] : [m[1], m[2]];
  return `${a} TUN ${b}`;
}

/** Genre et carrosserie de la carte → catégorie de l'app, ou null si le doute est permis. */
export function categoryOf(genre, body) {
  const s = `${genre ?? ''} ${body ?? ''}`.toLowerCase();
  if (/frigo|isotherm|مبرد|تبريد/.test(s)) return 'frigo';
  if (/tracteur\s*(routier|rout)|semi|مجرور/.test(s)) return 'semi';
  if (/camionnette|fourgon|شاحنة خفيفة/.test(s)) return 'camionnette';
  if (/camion|شاحنة/.test(s)) return 'poids_lourd';
  if (/particuli|tourisme|سيارة/.test(s)) return 'tourisme';
  return null;
}

export function toVehicle(r) {
  const kg = Math.round(Number(r?.charge_utile_kg));
  const genre = text(r?.genre);
  return {
    plate: normalizePlate(r?.immatriculation),
    type: categoryOf(genre, text(r?.carrosserie)),
    model: [text(r?.constructeur), text(r?.type_commercial)].filter(Boolean).join(' ').slice(0, 80) || null,
    capacity_kg: kg > 0 && kg <= 60000 ? kg : null,
  };
}

const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

export async function readCarteGrise(request, env) {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);

  // Réservé aux personnes connectées à l'app, avec une limite par compte.
  const auth = request.headers.get('Authorization');
  if (!auth) return json({ error: 'not_signed_in' }, 401);
  const who = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { Authorization: auth, apikey: env.SUPABASE_KEY } });
  if (!who.ok) return json({ error: 'not_signed_in' }, 401);
  const { id } = await who.json();
  if (!(await env.SCAN_LIMIT.limit({ key: id })).success) return json({ error: 'scan_too_many' }, 429);

  if (Number(request.headers.get('Content-Length')) > MAX_CHARS) return json({ error: 'photo_too_big' }, 413);
  const image = await request.text();
  if (image.length > MAX_CHARS) return json({ error: 'photo_too_big' }, 413);
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(image)) return json({ error: 'scan_failed' }, 400);

  try {
    const out = await env.AI.run(MODEL, {
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: image } }] }],
      response_format: { type: 'json_schema', json_schema: schema },
      temperature: 0,
      max_tokens: 400,
    });
    const raw = out.response ?? out.choices?.[0]?.message?.content;
    const vehicle = toVehicle(typeof raw === 'string' ? JSON.parse(raw) : raw);
    if (!vehicle.plate && !vehicle.model && !vehicle.type) return json({ error: 'scan_unreadable' }, 422);
    return json(vehicle);
  } catch (e) {
    const msg = String(e?.message ?? e);
    // Le message d'erreur ne contient pas la photo ; on ne note jamais ce qui a été lu.
    console.error('carte-grise', msg.slice(0, 200));
    return /4006|neurons|allocation/i.test(msg) ? json({ error: 'scan_quota' }, 503) : json({ error: 'scan_failed' }, 502);
  }
}
