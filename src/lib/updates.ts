import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import * as Updates from 'expo-updates';

// Numéro de la version chargée, écrit dans index.html par scripts/build-web.js.
function currentBuildId() {
  if (typeof document === 'undefined') return 'dev';
  return document.querySelector('meta[name="rayyes-build"]')?.getAttribute('content') ?? 'dev';
}
const CHECK_EVERY_MS = 5 * 60_000;

async function webHasNewVersion() {
  const current = currentBuildId();
  if (current === 'dev' || typeof window === 'undefined') return false;
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return false;
    const { version } = await res.json();
    return !!version && version !== current;
  } catch {
    return false;
  }
}

export type UpdateState = 'idle' | 'checking' | 'ready' | 'latest' | 'failed';
let state: UpdateState = 'idle';
let running: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (s: UpdateState) => { state = s; listeners.forEach((f) => f()); };

async function look(atLaunch: boolean) {
  if (Platform.OS === 'web') {
    if (!(await webHasNewVersion())) return set('latest');
    const key = 'rayyes-reloaded-for';
    if (atLaunch && sessionStorage.getItem(key) !== currentBuildId()) {
      sessionStorage.setItem(key, currentBuildId());
      window.location.reload();
      return;
    }
    return set('ready');
  }
  if (!Updates.isEnabled) return set('latest');
  try {
    const found = (await Updates.checkForUpdateAsync()).isAvailable && (await Updates.fetchUpdateAsync()).isNew;
    set(found ? 'ready' : 'latest');
  } catch {
    set('failed'); // hors ligne, ou déjà en cours de téléchargement par le système
  }
}

/** Cherche et télécharge une nouvelle version. Une seule recherche à la fois ; « prête » le reste. */
export function checkForUpdate(atLaunch = false): Promise<void> {
  if (state === 'ready') return Promise.resolve();
  if (!running) {
    set('checking');
    running = look(atLaunch).finally(() => { running = null; });
  }
  return running;
}

export async function applyUpdate() {
  if (Platform.OS === 'web') window.location.reload();
  else await Updates.reloadAsync();
}

/** Bouton « Mettre à jour » d'une notification : télécharge puis relance l'app, sans autre question. */
export async function updateNow() {
  await checkForUpdate();
  if (state === 'ready') await applyUpdate();
}

export const useUpdateState = () => useSyncExternalStore((f) => { listeners.add(f); return () => { listeners.delete(f); }; }, () => state, () => state);

/**
 * Mises à jour automatiques.
 * - Web : à l'ouverture, une nouvelle version publiée est chargée tout de suite ;
 *   pendant l'utilisation, un bandeau propose de recharger.
 * - Android / iPhone (EAS Update) : la nouvelle version est téléchargée en arrière-plan,
 *   appliquée au prochain lancement, ou tout de suite avec le bouton du bandeau.
 */
export function useAutoUpdates() {
  useEffect(() => {
    checkForUpdate(true);
    const timer = setInterval(() => checkForUpdate(), CHECK_EVERY_MS);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') checkForUpdate(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, []);
}
