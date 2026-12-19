import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { useTranslation } from 'react-i18next';
import { api } from './api';
import { loadSavedLang, setLang as setLangI18n } from '@/i18n';
import type { Lang, Profile } from './types';

interface SessionValue {
  ready: boolean;
  userId: string | null;
  profile: Profile | null;
  lang: Lang;
  refreshProfile: () => Promise<void>;
  setLang: (l: Lang) => Promise<void>;
  /** Vrai si l'app vient de déconnecter ce compte parce qu'il a été ouvert ailleurs. */
  kicked: boolean;
  clearKicked: () => void;
}

const Ctx = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation();
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [kicked, setKicked] = useState(false);

  const refreshProfile = useCallback(async () => {
    try {
      setProfile(await api.getMyProfile());
    } catch {
      setProfile(null);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      await loadSavedLang();
      const id = await api.getUserId();
      if (!alive) return;
      setUserId(id);
      if (id) await refreshProfile();
      setReady(true);
    })();
    const off = api.onAuthChange(async (id) => {
      setUserId(id);
      if (id) await refreshProfile();
      else setProfile(null);
    });
    return () => {
      alive = false;
      off();
    };
  }, [refreshProfile]);

  // Vérifie régulièrement que ce compte n'a pas été ouvert sur un autre appareil.
  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    const verify = async () => {
      if (stopped) return;
      if (!(await api.isCurrentDevice())) {
        setKicked(true);
        await api.signOut();
      }
    };
    verify();
    const timer = setInterval(verify, 60_000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') verify(); });
    const onVis = () => { if (typeof document !== 'undefined' && document.visibilityState === 'visible') verify(); };
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis);
    return () => {
      stopped = true;
      clearInterval(timer);
      sub.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis);
    };
  }, [userId]);

  const setLang = useCallback(async (l: Lang) => {
    await setLangI18n(l);
    if (profile && profile.lang !== l) {
      try {
        setProfile(await api.saveMyProfile({ ...profile, lang: l }));
      } catch {
        /* la langue reste changée localement */
      }
    }
  }, [profile]);

  return (
    <Ctx.Provider value={{ ready, userId, profile, lang: (i18n.language as Lang) ?? 'ar', refreshProfile, setLang, kicked, clearKicked: () => setKicked(false) }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside provider');
  return v;
}
