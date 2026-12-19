import type { Location } from './types';

// Même liste que supabase/migrations/0002_seed_locations.sql
const rows: [string, string, string, Location['kind']][] = [
  ['ميناء بنزرت', 'Port de Bizerte', 'Bizerte', 'port'],
  ['ميناء غار الملح', 'Port de Ghar El Melh', 'Bizerte', 'port'],
  ['ميناء حلق الوادي', 'Port de La Goulette', 'Tunis', 'port'],
  ['سوق الجملة بئر القصعة', 'Marché de gros Bir El Kassaa', 'Ben Arous', 'market'],
  ['ميناء قليبية', 'Port de Kélibia', 'Nabeul', 'port'],
  ['ميناء الهوارية', "Port d'El Haouaria", 'Nabeul', 'port'],
  ['ميناء سوسة', 'Port de Sousse', 'Sousse', 'port'],
  ['ميناء المنستير', 'Port de Monastir', 'Monastir', 'port'],
  ['ميناء طبلبة', 'Port de Téboulba', 'Monastir', 'port'],
  ['ميناء المهدية', 'Port de Mahdia', 'Mahdia', 'port'],
  ['ميناء الشابة', 'Port de Chebba', 'Mahdia', 'port'],
  ['ميناء صفاقس', 'Port de Sfax', 'Sfax', 'port'],
  ['سوق السمك صفاقس', 'Marché aux poissons de Sfax', 'Sfax', 'market'],
  ['ميناء قرقنة (سيدي يوسف)', 'Port de Kerkennah (Sidi Youssef)', 'Sfax', 'port'],
  ['ميناء قابس', 'Port de Gabès', 'Gabès', 'port'],
  ['ميناء جرجيس', 'Port de Zarzis', 'Médenine', 'port'],
  ['ميناء حومة السوق (جربة)', 'Port de Houmt Souk (Djerba)', 'Médenine', 'port'],
  ['ميناء طبرقة', 'Port de Tabarka', 'Jendouba', 'port'],
  ['تونس العاصمة', 'Tunis', 'Tunis', 'city'],
  ['صفاقس المدينة', 'Sfax ville', 'Sfax', 'city'],
];

export const demoLocations: Location[] = rows.map(([name_ar, name_fr, governorate, kind], i) => ({
  id: i + 1, name_ar, name_fr, governorate, kind,
}));
