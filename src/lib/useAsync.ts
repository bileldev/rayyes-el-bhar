import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

// Charge des données à chaque retour sur l'écran.
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(async () => {
    setLoading(true);
    try { setData(await fn()); setError(null); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setLoading(false); }
  }, deps);
  useFocusEffect(useCallback(() => { run(); }, [run]));
  return { data, error, loading, reload: run };
}
