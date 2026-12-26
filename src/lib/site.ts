import { Platform } from 'react-native';

export const SITE_URL = 'https://rayyes-el-bhar.tutorkoda.workers.dev';

/** Adresse d'une route du site : relative dans le navigateur, complète dans l'app installée. */
export const apiUrl = (path: string) => (Platform.OS === 'web' ? path : SITE_URL + path);
