import type { Lang } from './types';

// « Ville » = gouvernorat. Le nom français est enregistré ; l'arabe est seulement affiché,
// pour qu'un client en français trouve un transporteur qui publie en arabe.
const arabic: Record<string, string> = {
  'Tunis': 'تونس', 'Ariana': 'أريانة', 'Ben Arous': 'بن عروس', 'Manouba': 'منوبة', 'Nabeul': 'نابل', 'Zaghouan': 'زغوان',
  'Bizerte': 'بنزرت', 'Béja': 'باجة', 'Jendouba': 'جندوبة', 'Le Kef': 'الكاف', 'Siliana': 'سليانة', 'Sousse': 'سوسة',
  'Monastir': 'المنستير', 'Mahdia': 'المهدية', 'Sfax': 'صفاقس', 'Kairouan': 'القيروان', 'Kasserine': 'القصرين',
  'Sidi Bouzid': 'سيدي بوزيد', 'Gabès': 'قابس', 'Médenine': 'مدنين', 'Tataouine': 'تطاوين', 'Gafsa': 'قفصة',
  'Tozeur': 'توزر', 'Kébili': 'قبلي',
};
export const cities = Object.keys(arabic);
export const cityName = (c: string, lang: Lang) => (lang === 'ar' ? arabic[c] ?? c : c);
export const placeName = (city: string, area: string | null, lang: Lang) => cityName(city, lang) + (area ? ` · ${area}` : '');
