import type { Lang, Location } from './types';

/** Numéro, immatriculation ou modèle : toujours lu de gauche à droite, même dans une phrase en arabe. */
export const ltr = (s: string) => `\u2066${s}\u2069`;

const pad = (n: number) => String(n).padStart(2, '0');

// Chiffres occidentaux dans les deux langues, comme prévu dans le plan.
export function formatDateTime(iso: string) {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDate(iso: string) {
  const d = new Date(iso);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function todayISO(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(`${s}T12:00:00`).getTime());
export const isTime = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

export function locName(l: Location, lang: Lang) {
  return lang === 'ar' ? l.name_ar : l.name_fr;
}
