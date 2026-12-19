import { useCallback, useEffect, useState } from 'react';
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

async function nativeFetchUpdate() {
  if (!Updates.isEnabled) return false;
  try {
    const check = await Updates.checkForUpdateAsync();
    if (!check.isAvailable) return false;
    const res = await Updates.fetchUpdateAsync();
    return res.isNew;
  } catch {
    return false;
  }
}

/**
 * Mises à jour automatiques.
 * - Web : à l'ouverture, une nouvelle version publiée est chargée tout de suite ;
 *   pendant l'utilisation, un bandeau propose de recharger.
 * - Android / iPhone (EAS Update) : la nouvelle version est téléchargée en arrière-plan,
 *   appliquée au prochain lancement, ou tout de suite avec le bouton du bandeau.
 */
export function useAppUpdates() {
  const [ready, setReady] = useState(false);

  const check = useCallback(async (atLaunch: boolean) => {
    if (Platform.OS === 'web') {
      if (!(await webHasNewVersion())) return;
      const key = 'rayyes-reloaded-for';
      if (atLaunch && sessionStorage.getItem(key) !== currentBuildId()) {
        sessionStorage.setItem(key, currentBuildId());
        window.location.reload();
        return;
      }
      setReady(true);
    } else if (await nativeFetchUpdate()) {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    check(true);
    const timer = setInterval(() => check(false), CHECK_EVERY_MS);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') check(false); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [check]);

  const apply = useCallback(async () => {
    if (Platform.OS === 'web') window.location.reload();
    else await Updates.reloadAsync();
  }, []);

  return { updateReady: ready, applyUpdate: apply };
}
