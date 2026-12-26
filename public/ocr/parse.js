// Des lignes lues sur la carte grise aux champs de la fiche véhicule.
// Une ligne : { la, ar, x, y, w, h } — texte lu en lettres latines, texte lu en arabe, centre et taille.
//
// La carte tunisienne a deux faces :
// - avant : immatriculation (à la verticale, au bord gauche), constructeur, type commercial, genre, « CIN (ou MF) » ;
// - arrière : carrosserie, PTAC, poids à vide, charge utile (en tonnes : « 0.830 طن »).

/** Le modèle rend l'arabe dans l'ordre de l'image, de gauche à droite : on le remet à l'endroit, sans espaces ni voyelles. */
export const arabic = (s) => [...(s ?? '')].reverse().join('')
  .replace(/[\u0640\u064b-\u0652\s]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي');
/** Lettres latines sans accents ni espaces. */
export const latin = (s) => (s ?? '').normalize('NFD').replace(/[\u0300-\u036f\s]/g, '').toUpperCase();

/** Nombre de lettres à changer pour passer de a à b. */
export function distance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
/** Vrai si le mot est dans le texte, avec une lettre mal lue au plus (mots de 5 lettres ou plus). */
export function has(text, word) {
  if (text.includes(word)) return true;
  if (word.length < 5) return false;
  for (let i = 0; i + word.length - 1 <= text.length; i++) {
    for (const n of [-1, 0, 1]) if (distance(text.slice(i, i + word.length + n), word) <= 1) return true;
  }
  return false;
}

/** Genre et carrosserie → catégorie de l'app, ou null si le doute est permis. */
export function categoryOf(ar) {
  if (/مبرد|تبريد/.test(ar)) return 'frigo';
  if (/مجرور/.test(ar) || has(ar, 'جرار')) return 'semi';
  if (has(ar, 'خفيفة')) return 'camionnette';
  if (has(ar, 'شاحنة')) return 'poids_lourd';
  if (has(ar, 'سيارة')) return 'tourisme';
  return null;
}

const BRANDS = ['ASTRA', 'BMC', 'CHERY', 'CHEVROLET', 'CITROEN', 'DACIA', 'DAEWOO', 'DAF', 'DFSK', 'DONGFENG', 'FAW', 'FIAT', 'FORD',
  'FOTON', 'GREAT WALL', 'HINO', 'HYUNDAI', 'ISUZU', 'IVECO', 'JAC', 'JMC', 'KIA', 'MAHINDRA', 'MAN', 'MAZDA', 'MERCEDES', 'MERCEDES BENZ',
  'MITSUBISHI', 'NISSAN', 'OPEL', 'PEUGEOT', 'RENAULT', 'RENAULT TRUCKS', 'SCANIA', 'SEAT', 'SINOTRUK', 'SKODA', 'SUZUKI', 'TATA',
  'TOYOTA', 'VOLKSWAGEN', 'VOLVO', 'WALLYS'];
/** Corrige une lettre mal lue dans une marque connue ; garde les autres telles quelles. */
function brandOf(raw) {
  const s = latin(raw).replace(/[^A-Z0-9]/g, '');
  const known = BRANDS.map((b) => [b, distance(s, b.replace(' ', ''))]).filter(([b, d]) => d === 0 || (d === 1 && b.length > 4)).sort((a, b) => a[1] - b[1])[0];
  return known?.[0] ?? null;
}

const LABEL = /CONSTRUCTEUR|COMMERCIAL|SERIE|GENRE|COULEUR|DPMC|IMMATRICULATION|TUNISIENNE|ADRESSE|PRENOM|\(OU/;
/** Ce qui est écrit juste sous un libellé, dans la même colonne. */
function under(lines, label) {
  if (!label) return null;
  const left = (l) => l.x - l.w / 2;
  return lines
    .filter((l) => l !== label && l.y - label.y > label.h * 0.35 && l.y - label.y < label.h * 2.2 && Math.abs(left(l) - left(label)) < label.h * 2)
    .sort((a, b) => a.y - b.y)[0] ?? null;
}

/** Face avant. side : les lignes du bord gauche, l'image tournée pour lire l'immatriculation. */
export function readFront(lines, side) {
  // Immatriculation : la série (3 chiffres au plus), « تونس », le numéro (4 chiffres au plus).
  let plate = null;
  const nums = side.filter((l) => /^\d{1,4}$/.test(latin(l.la))).sort((a, b) => b.h - a.h).slice(0, 2).sort((a, b) => a.x - b.x);
  const whole = side.map((l) => latin(l.la).match(/^(\d{1,3})\D{2,8}(\d{1,4})$/)).find(Boolean);
  const [serie, number] = nums.length === 2 ? nums.map((l) => latin(l.la)) : whole ? whole.slice(1) : [];
  if (serie && serie.length <= 3 && side.some((l) => has(arabic(l.ar), 'تونس'))) plate = `${serie} TUN ${number}`;

  // Matricule fiscale : 7 chiffres et une lettre. Une CIN (8 chiffres) n'est jamais renvoyée.
  const id = lines.map((l) => latin(l.la)).filter((s) => /CIN|\(?OU|MF/.test(s) || /^\d{7}[A-Z]/.test(s))
    .map((s) => s.match(/(?<!\d)\d{7}[A-Z](?=CIN|\W|$)/)?.[0]).find(Boolean) ?? null;

  const genre = lines.find((l) => has(arabic(l.ar), 'الصنف') || /GENRE/.test(latin(l.la)));
  // Sur certaines photos, le libellé et la valeur sont deux lignes séparées, à la même hauteur.
  const row = genre ? lines.filter((l) => Math.abs(l.y - genre.y) < genre.h * 0.4) : [];
  const type = categoryOf(row.map((l) => arabic(l.ar)).join(' '));

  const maker = lines.find((l) => /CONSTRUCTEUR/.test(latin(l.la)) && !/TYPE/.test(latin(l.la)));
  const value = under(lines, maker);
  const brand = (value && brandOf(value.la)) ?? lines.map((l) => brandOf(l.la)).find(Boolean) ?? null;
  const label = lines.find((l) => /COMMERCIAL/.test(latin(l.la)));
  const name = under(lines, label);
  const model = name && !LABEL.test(latin(name.la)) && /^[A-Z0-9 ./-]{2,30}$/i.test(name.la) && !/\d{4}[/-]\d{2}/.test(name.la) ? name.la.trim() : null;

  return { plate, type, model: [brand, brand && model].filter(Boolean).join(' ') || null, capacity_kg: null, tax_id: id };
}

/** Face arrière : la charge utile, seulement si poids total = poids à vide + charge utile. */
export function readBack(lines) {
  const kg = lines.flatMap((l) => {
    const m = l.la.replace(/\s/g, '').match(/(?<![\d.,])(\d{1,2})[.,](\d{3})(?!\d)/);
    return m ? [{ kg: Number(m[1]) * 1000 + Number(m[2]), y: l.y, h: l.h }] : [];
  }).filter((n) => n.kg > 0 && n.kg <= 60000);
  const yOf = (fr, ar) => lines.find((l) => fr.test(latin(l.la)) || has(arabic(l.ar), ar))?.y;
  const [emptyY, loadY] = [yOf(/POIDS.?A.?VIDE|AVIDE/, 'الفارغ'), yOf(/CHARGE.?UTILE|UTILE/, 'الحمولة')];
  let capacity_kg = null;
  if (emptyY != null && loadY != null) {
    for (const total of kg) for (const a of kg) for (const b of kg) {
      if (a === b || a === total || b === total || Math.abs(total.kg - a.kg - b.kg) > 20) continue;
      // a est sur la ligne du poids à vide, b sur celle de la charge utile.
      if (Math.abs(a.y - emptyY) < Math.abs(a.y - loadY) && Math.abs(b.y - loadY) < Math.abs(b.y - emptyY)) capacity_kg = b.kg;
    }
  }
  const frigo = capacity_kg && lines.some((l) => categoryOf(arabic(l.ar)) === 'frigo');
  return { plate: null, type: frigo ? 'frigo' : null, model: null, capacity_kg, tax_id: null };
}
