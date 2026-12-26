// Lecture de la carte grise dans le téléphone, sans serveur : la photo ne quitte pas l'appareil.
// Modèles PP-OCRv5 mobile de PaddleOCR (voir LICENCES.txt), exécutés par ONNX Runtime Web.
import * as ort from './ort.wasm.min.mjs';
import { readBack, readFront } from './parse.js';

ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = true; // calculs à part, pour ne pas bloquer l'écran
ort.env.wasm.wasmPaths = new URL('./', import.meta.url).href;

// Les fichiers (environ 25 Mo téléchargés) sont gardés dans le téléphone : la mémoire normale d'une page est trop
// petite pour eux. Changer ce nom si un fichier change : l'ancienne copie est alors effacée.
const STORE = 'carte-grise-1';
async function load(name) {
  const url = new URL(name, import.meta.url).href;
  const store = await globalThis.caches?.open(STORE).catch(() => null);
  let res = await store?.match(url);
  if (!res) {
    res = await fetch(url);
    if (!res.ok) throw new Error(`${name} ${res.status}`);
    await store?.put(url, res.clone()).catch(() => {}); // plus de place : on lit quand même
  }
  return res;
}
globalThis.caches?.keys().then((all) => all.filter((k) => k.startsWith('carte-grise-') && k !== STORE).forEach((k) => caches.delete(k))).catch(() => {});

const once = (f) => { let p; return () => (p ??= f().catch((e) => { p = undefined; throw e; })); };
const runtime = once(async () => { ort.env.wasm.wasmBinary = await (await load('ort-wasm-simd-threaded.wasm')).arrayBuffer(); });
const session = async (name) => {
  const [file] = await Promise.all([load(name).then((r) => r.arrayBuffer()), runtime()]);
  return ort.InferenceSession.create(new Uint8Array(file), { executionProviders: ['wasm'] });
};
const reader = (name) => once(async () => {
  const [model, dict] = await Promise.all([session(`rec_${name}.onnx`), load(`${name}.txt`).then((r) => r.text())]);
  return { model, dict: dict.split('\n') };
});
const detector = once(() => session('det.onnx'));
const readers = { la: reader('la'), ar: reader('ar') };
/** Charge tout d'avance (environ 25 Mo la première fois, puis gardé par le navigateur). */
export const warmUp = () => Promise.all([detector(), readers.la(), readers.ar()]);

function canvasOf(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d', { willReadFrequently: true })];
}
/** Tourne l'image de 0, 90, 180 ou 270 degrés. */
function turn(src, degrees) {
  if (!degrees) return src;
  const [c, g] = canvasOf(...(degrees % 180 ? [src.height, src.width] : [src.width, src.height]));
  g.translate(c.width / 2, c.height / 2);
  g.rotate((degrees * Math.PI) / 180);
  g.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}
/** Pixels en nombres pour le modèle : bleu, vert, rouge, comme à son entraînement. */
function tensor(g, w, h, mean, std) {
  const { data } = g.getImageData(0, 0, w, h);
  const out = new Float32Array(3 * w * h);
  for (let i = 0, n = w * h; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (data[i * 4 + 2 - c] / 255 - mean[c]) / std[c];
  return new ort.Tensor('float32', out, [1, 3, h, w]);
}

/** Le plus petit rectangle, même penché, autour des points. */
function rectAround(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const h = [];
    for (const p of list) { while (h.length > 1 && cross(h.at(-2), h.at(-1), p) <= 0) h.pop(); h.push(p); }
    return h.slice(0, -1);
  };
  const hull = [...half(pts), ...half([...pts].reverse())];
  let best = null;
  for (let i = 0; i < hull.length; i++) {
    const [p, q] = [hull[i], hull[(i + 1) % hull.length]];
    const t = Math.atan2(q[1] - p[1], q[0] - p[0]);
    const [cos, sin] = [Math.cos(t), Math.sin(t)];
    const u = hull.map(([x, y]) => x * cos + y * sin);
    const v = hull.map(([x, y]) => y * cos - x * sin);
    const [u0, u1, v0, v1] = [Math.min(...u), Math.max(...u), Math.min(...v), Math.max(...v)];
    const [w, h, cu, cv] = [u1 - u0 + 1, v1 - v0 + 1, (u0 + u1) / 2, (v0 + v1) / 2];
    if (!best || w * h < best.w * best.h) best = { x: cu * cos - cv * sin, y: cu * sin + cv * cos, w, h, t };
  }
  // Angle ramené entre -45 et 45 degrés : w est alors la largeur à l'écran.
  while (best.t > Math.PI / 4) best = { ...best, t: best.t - Math.PI / 2, w: best.h, h: best.w };
  while (best.t < -Math.PI / 4) best = { ...best, t: best.t + Math.PI / 2, w: best.h, h: best.w };
  return best;
}

/** Trouve les lignes de texte. */
async function detect(src, size) {
  const k = size / Math.max(src.width, src.height);
  const [w, h] = [src.width, src.height].map((n) => Math.max(32, Math.round((n * k) / 32) * 32));
  const [, g] = canvasOf(w, h);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, w, h);
  const net = await detector();
  const out = await net.run({ [net.inputNames[0]]: tensor(g, w, h, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]) });
  const map = out[net.outputNames[0]].data;
  const seen = new Uint8Array(w * h);
  const boxes = [];
  for (let start = 0; start < map.length; start++) {
    if (seen[start] || map[start] <= 0.3) continue;
    const stack = [start];
    const edge = [];
    let [n, sum] = [0, 0];
    seen[start] = 1;
    while (stack.length) {
      const i = stack.pop();
      const x = i % w;
      n++; sum += map[i];
      let border = false;
      for (const [j, ok] of [[i - 1, x > 0], [i + 1, x < w - 1], [i - w, i >= w], [i + w, i + w < map.length]]) {
        if (!ok || map[j] <= 0.3) { border = true; continue; }
        if (!seen[j]) { seen[j] = 1; stack.push(j); }
      }
      if (border) edge.push([x, (i - x) / w]);
    }
    if (n < 30 || sum / n < 0.5) continue;
    const r = rectAround(edge);
    // Le modèle dessine des zones plus petites que le texte : on les agrandit.
    const d = (r.w * r.h * 1.6) / (2 * (r.w + r.h));
    boxes.push({ x: (r.x * src.width) / w, y: (r.y * src.height) / h, w: ((r.w + 2 * d) * src.width) / w, h: ((r.h + 2 * d) * src.height) / h, t: r.t });
  }
  return boxes;
}

/** Lit une ligne avec un des deux alphabets. */
async function recognize(src, b, name) {
  const { model, dict } = await readers[name]();
  const w = Math.max(48, Math.ceil((48 * b.w) / b.h));
  const [, g] = canvasOf(w, 48);
  g.imageSmoothingQuality = 'high';
  g.scale(w / b.w, 48 / b.h);
  g.translate(b.w / 2, b.h / 2);
  g.rotate(-b.t);
  g.drawImage(src, -b.x, -b.y);
  const out = (await model.run({ [model.inputNames[0]]: tensor(g, w, 48, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]) }))[model.outputNames[0]];
  const [, steps, classes] = out.dims;
  let [text, score, n, last] = ['', 0, 0, 0];
  for (let s = 0; s < steps; s++) {
    let k = 0;
    for (let c = 1; c < classes; c++) if (out.data[s * classes + c] > out.data[s * classes + k]) k = c;
    if (k && k !== last) { text += dict[k] ?? ' '; score += out.data[s * classes + k]; n++; }
    last = k;
  }
  return { text, score: n ? score / n : 0 };
}

const flat = (b) => b.w > b.h * 1.5;
async function readLines(src, boxes) {
  const lines = [];
  // Les phrases très longues (mentions légales du dos) ne servent à rien.
  for (const b of boxes.filter((x) => flat(x) && x.w < x.h * 16)) {
    // Le modèle arabe lit aussi les lettres latines. L'autre ne sert que s'il hésite.
    const ar = await recognize(src, b, 'ar');
    const la = ar.score > 0.93 ? ar : await recognize(src, b, 'la');
    if (Math.max(la.score, ar.score) > 0.5) lines.push({ ...b, la: la.text, ar: ar.text });
  }
  return lines;
}

/** Remet la carte à l'endroit : le sens où les plus longues lignes se lisent le mieux. */
async function upright(src) {
  let boxes = await detect(src, 1280);
  const long = boxes.reduce((n, b) => n + (flat(b) ? b.w : -b.h), 0);
  if (long < 0) { src = turn(src, 270); boxes = await detect(src, 1280); }
  const sample = boxes.filter(flat).sort((a, b) => b.w - a.w).slice(0, 3);
  let [up, down] = [0, 0];
  const over = turn(src, 180);
  for (const b of sample) {
    const c = { ...b, x: src.width - b.x, y: src.height - b.y };
    up += (await recognize(src, b, 'ar')).score;
    down += (await recognize(over, c, 'ar')).score;
  }
  return down > up ? { src: over, boxes: await detect(over, 1280) } : { src, boxes };
}

/** Lit une face. photo : data URI. Renvoie les champs lus, ou lance scan_unreadable. */
export async function readCard(photo, side) {
  const img = new Image();
  img.src = photo;
  await img.decode().catch(() => { throw new Error('photo_unreadable'); });
  const k = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
  const [c, g] = canvasOf(img.naturalWidth * k, img.naturalHeight * k);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, c.width, c.height);

  const { src, boxes } = await upright(c);
  const lines = await readLines(src, boxes);
  if (side === 'back') {
    const card = readBack(lines);
    if (!card.capacity_kg) throw new Error('scan_unreadable');
    return card;
  }
  // L'immatriculation est écrite de bas en haut, au bord gauche : on tourne ce bord pour la lire.
  const left = lines.length ? Math.min(...lines.map((l) => l.x - l.w / 2)) : 0;
  const right = lines.length ? Math.max(...lines.map((l) => l.x + l.w / 2)) : src.width;
  const strip = Math.min(src.width, left + (right - left) * 0.12);
  const from = Math.max(0, left - (right - left) * 0.3);
  const [e, eg] = canvasOf(strip - from, src.height);
  eg.drawImage(src, -from, 0);
  const edge = turn(e, 90);
  const card = readFront(lines, await readLines(edge, await detect(edge, 960)));
  if (!card.plate && !card.tax_id && !card.model) throw new Error('scan_unreadable');
  return card;
}
