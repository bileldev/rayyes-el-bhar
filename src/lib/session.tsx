import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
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
}

const Ctx = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const { i18n } = useTranslation();
  const [ready, setReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);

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
    <Ctx.Provider value={{ ready, userId, profile, lang: (i18n.language as Lang) ?? 'ar', refreshProfile, setLang }}>
      {children}
    </Ctx.Provider>
  );
}

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useSession outside provider');
  return v;
}
