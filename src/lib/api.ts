import { createSupabaseApi } from './supabaseApi';
import { createDemoApi } from './demoApi';
import type { Api } from './types';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;
const forceDemo = process.env.EXPO_PUBLIC_DEMO === '1';

// Sans clés Supabase (ou avec EXPO_PUBLIC_DEMO=1), l'app tourne en mode démo local.
export const api: Api = url && key && !forceDemo ? createSupabaseApi(url, key) : createDemoApi();
