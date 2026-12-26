// Lecture d'une carte grise : POST /api/carte-grise?side=front|back
// Corps : la photo d'une face en data URI (text/plain). En-tête : le jeton de connexion de l'app.
// La photo est lue par un modèle de Workers AI (quota gratuit par jour), jamais enregistrée.
// Le nom et l'adresse du propriétaire ne sont pas demandés. Le numéro « CIN (ou MF) » est lu, mais
// seule une matricule fiscale est renvoyée, jamais une CIN.
//
// La carte tunisienne a deux faces :
// - avant : immatriculation, constructeur, type commercial, genre, « CIN (ou MF) » ;
// - arrière : carrosserie, PTAC, poids à vide, charge utile (en tonnes : « 0.830 طن »).
const MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct';
const MAX_CHARS = 7_000_000; // ≈ 5 Mo de photo

const askFor = (...names) => ({
  type: 'object',
  properties: Object.fromEntries(names.map((n) => [n, { type: ['string', 'null'] }])),
  required: names,
});
const rules = `Recopie exactement ce qui est imprimé, en français ou en arabe. Mets null si l'information est absente ou illisible, ne devine jamais.
Ne donne ni le nom ni l'adresse du propriétaire.`;
// Pas d'exemple de valeur dans la face avant : quand il lit mal, le modèle recopie l'exemple.
const sides = {
  front: {
    schema: askFor('immatriculation', 'constructeur', 'type_commercial', 'type_constructeur', 'cin_ou_mf', 'genre_arabe', 'genre_francais'),
    prompt: `Voici la face avant d'une carte grise tunisienne (شهادة تسجيل).
${rules}
- immatriculation : sur le bord gauche, écrite de bas en haut : la série (3 chiffres au plus), « تونس », puis le numéro (4 chiffres au plus). Donne-la sous la forme série TUN numéro
- constructeur (الصانع) : la marque
- type_commercial (النوع التجاري) : le modèle, écrit juste à côté de ce libellé. Cette case est souvent vide : mets alors null
- type_constructeur (نوع الصنع) : le code du constructeur
- cin_ou_mf : le numéro écrit à gauche de « CIN (ou MF) », avec sa lettre s'il en a une
- genre_arabe (الصنف) : les mots arabes écrits à gauche de « Genre », tels quels
- genre_francais : la traduction en français de ces mots
Réponds en JSON.`,
  },
  back: {
    schema: askFor('carrosserie', 'ptac', 'poids_a_vide', 'charge_utile'),
    prompt: `Voici la face arrière d'une carte grise tunisienne.
${rules}
Les poids sont écrits en tonnes (طن) avec trois décimales : recopie le nombre et l'unité, par exemple « 1.250 طن ».
- carrosserie (الهيكل)
- ptac (PTAC/PTRA) : le poids total autorisé
- poids_a_vide (الوزن الفارغ)
- charge_utile (الحمولة)
Réponds en JSON.`,
  },
};

/** La photo avec son vrai type, lu dans ses premiers octets : l'app annonce parfois « image/heic » pour un JPEG. */
export function photoOf(body) {
  const data = body.match(/^data:[^,]*;base64,(.*)$/s)?.[1] ?? '';
  const type = data.startsWith('/9j/') ? 'jpeg' : data.startsWith('iVBORw0KGgo') ? 'png' : /^UklGR.{11}XRUJQ/.test(data) ? 'webp' : null;
  return type && `data:image/${type};base64,${data}`;
}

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
  if (a.length > 3) return null; // deux nombres de 4 chiffres : mal lu
  return `${a} TUN ${b}`;
}

/** « 0.830 طن », « 2,700 t » ou « 3850 kg » → kilogrammes. Un nombre sous 100 est en tonnes. */
export function kilos(raw) {
  const n = parseFloat((text(raw)?.match(/\d+(?:[.,]\d+)?/)?.[0] ?? '').replace(',', '.'));
  if (!(n > 0)) return null;
  const kg = Math.round(n < 100 ? n * 1000 : n);
  return kg <= 60000 ? kg : null;
}

/** La matricule fiscale (7 chiffres et une lettre) d'une société. Une CIN (8 chiffres) n'est jamais renvoyée. */
export function taxIdOf(raw) {
  return text(raw)?.replace(/[\s/.-]/g, '').toUpperCase().match(/^\d{7}[A-Z][A-Z0-9]{0,5}$/)?.[0] ?? null;
}

/** Genre et carrosserie de la carte → catégorie de l'app, ou null si le doute est permis. */
export function categoryOf(genre, body) {
  // Sans les traits d'allongement ni les voyelles : « شـــاحنة » → « شاحنة ».
  const s = `${genre ?? ''} ${body ?? ''}`.toLowerCase().replace(/[\u0640\u064b-\u0652]/g, '').replace(/\s+/g, ' ');
  if (/frigo|isotherm|مبرد|تبريد/.test(s)) return 'frigo';
  if (/tracteur\s*(routier|rout)|semi|مجرور|جرار/.test(s)) return 'semi';
  if (/camionnette|fourgon|(camion|v[ée]hicule utilitaire|utilitaire) l[ée]ger|خفيف/.test(s)) return 'camionnette';
  if (/camion|poids lourd|شاحنة/.test(s)) return 'poids_lourd';
  if (/particuli|tourisme|سيارة/.test(s)) return 'tourisme';
  return null;
}

/** Le genre n'est gardé que si le texte arabe et sa traduction disent la même chose. */
function typeOf(r) {
  const type = categoryOf(text(r?.genre_arabe));
  return type && type === categoryOf(text(r?.genre_francais)) ? type : null;
}

export function readFront(r) {
  const code = text(r?.type_constructeur);
  // Case vide : le modèle prend parfois le libellé ou la date d'à côté.
  const label = /DPMC|\bCIN\b|\bMF\b|genre|couleur|constructeur|commercial|s[ée]rie|\d{4}[/-]\d{2}/i;
  const name = label.test(r?.type_commercial ?? '') ? null : text(r?.type_commercial);
  const brand = text(r?.constructeur);
  return {
    plate: normalizePlate(r?.immatriculation),
    type: typeOf(r),
    // Le code du constructeur (« FCCG1 ») ne dit rien aux clients : on garde la marque seule.
    model: [brand, name !== code ? name : null].filter(Boolean).join(' ').slice(0, 80) || null,
    capacity_kg: null,
    tax_id: taxIdOf(r?.cin_ou_mf),
  };
}

export function readBack(r) {
  const [total, empty, load] = [kilos(r?.ptac), kilos(r?.poids_a_vide), kilos(r?.charge_utile)];
  // Sur la carte, poids total = poids à vide + charge utile. Sinon la photo a été mal lue.
  const sure = !!total && !!empty && !!load && Math.abs(total - empty - load) <= 20;
  return {
    plate: null,
    type: sure && categoryOf(null, text(r?.carrosserie)) === 'frigo' ? 'frigo' : null,
    model: null,
    capacity_kg: sure ? load : null,
    tax_id: null,
  };
}

/** Une photo prise en hauteur montre la carte couchée : le modèle invente alors des valeurs. On la redresse. */
async function turn(env, image, degrees) {
  if (!degrees) return image;
  const bytes = Uint8Array.from(atob(image.slice(image.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const out = await env.IMAGES.input(new Blob([bytes]).stream()).transform({ rotate: degrees }).output({ format: 'image/jpeg', quality: 85 });
  const turned = new Uint8Array(await out.response().arrayBuffer());
  let bin = '';
  for (let i = 0; i < turned.length; i += 8192) bin += String.fromCharCode(...turned.subarray(i, i + 8192));
  return `data:image/jpeg;base64,${btoa(bin)}`;
}

async function anglesOf(env, image) {
  const bytes = Uint8Array.from(atob(image.slice(image.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  const { width, height } = await env.IMAGES.info(new Blob([bytes]).stream());
  return height > width ? [270, 90] : [0, 180];
}

async function ask(env, side, image) {
  const out = await env.AI.run(MODEL, {
    messages: [{ role: 'user', content: [{ type: 'text', text: sides[side].prompt }, { type: 'image_url', image_url: { url: image } }] }],
    response_format: { type: 'json_schema', json_schema: sides[side].schema },
    temperature: 0,
    max_tokens: 400,
  });
  const raw = out.response ?? out.choices?.[0]?.message?.content;
  return typeof raw === 'string' ? JSON.parse(raw) : raw;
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
  const body = await request.text();
  if (body.length > MAX_CHARS) return json({ error: 'photo_too_big' }, 413);
  const image = photoOf(body);
  if (!image) return json({ error: 'photo_unreadable' }, 400);

  // Les anciennes versions de l'app n'envoient pas la face : c'était l'avant.
  const side = new URL(request.url).searchParams.get('side') === 'back' ? 'back' : 'front';
  const good = side === 'back' ? (c) => c.capacity_kg : (c) => /^\d{1,3} TUN \d{1,4}$/.test(c.plate ?? '') && c.model;

  try {
    let best = null;
    for (const degrees of await anglesOf(env, image)) {
      const answer = await ask(env, side, await turn(env, image, degrees));
      const card = side === 'back' ? readBack(answer) : readFront(answer);
      if (good(card)) return json(card);
      best ??= card;
    }
    if (side === 'back' || !best.plate) return json({ error: 'scan_unreadable' }, 422);
    return json(best);
  } catch (e) {
    const msg = String(e?.message ?? e);
    // Le message d'erreur ne contient pas la photo ; on ne note jamais ce qui a été lu.
    console.error('carte-grise', msg.slice(0, 200));
    return /4006|neurons|allocation/i.test(msg) ? json({ error: 'scan_quota' }, 503) : json({ error: 'scan_failed' }, 502);
  }
}
