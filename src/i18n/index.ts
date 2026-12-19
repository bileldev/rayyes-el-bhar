import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { getLocales } from 'expo-localization';
import { Platform } from 'react-native';
import { storage } from '@/lib/storage';
import type { Lang } from '@/lib/types';
import ar from './ar.json';
import fr from './fr.json';

const LANG_KEY = 'rayyes-lang';

function deviceLang(): Lang {
  try {
    return getLocales()[0]?.languageCode === 'fr' ? 'fr' : 'ar';
  } catch {
    return 'ar';
  }
}

i18n.use(initReactI18next).init({
  resources: { ar: { translation: ar }, fr: { translation: fr } },
  lng: deviceLang(),
  fallbackLng: 'fr',
  interpolation: { escapeValue: false },
});

export function applyDirection(lang: Lang) {
  // Le sens (droite à gauche) est appliqué par le style `direction` de la vue racine,
  // ce qui marche tout de suite sur web, Android et iPhone. Sur le web on règle aussi <html lang>.
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.documentElement.lang = lang;
  }
}

export async function loadSavedLang() {
  const saved = (await storage.getItem(LANG_KEY)) as Lang | null;
  const lang = saved ?? (i18n.language as Lang);
  await i18n.changeLanguage(lang);
  applyDirection(lang);
  return lang;
}

export async function setLang(lang: Lang) {
  await storage.setItem(LANG_KEY, lang);
  await i18n.changeLanguage(lang);
  applyDirection(lang);
}

export default i18n;
