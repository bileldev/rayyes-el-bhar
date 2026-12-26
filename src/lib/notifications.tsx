import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { api } from './api';
import { useSession } from './session';
import { notificationsModule, registerForPush, setAppBadge, setUpdateButton, UPDATE_ACTION } from './push';
import { updateNow } from './updates';
import { onWebNotificationOpen } from './webPush';
import type { AppNotification } from './types';
import type { NotificationResponse } from 'expo-notifications';

interface NotificationsValue {
  unread: number;
  /** Dernière notification arrivée pendant que l'app est ouverte (bannière). */
  toast: AppNotification | null;
  dismissToast: () => void;
  refresh: () => Promise<void>;
  /** Incrémenté à chaque nouvelle notification : les écrans s'en servent pour se recharger. */
  tick: number;
}

const Ctx = createContext<NotificationsValue | null>(null);

/** action : bouton touché sur la notification du téléphone, s'il y en a un. */
export function openNotification(n: Pick<AppNotification, 'id' | 'request_id'>, action?: string) {
  api.markNotificationsRead([n.id]).catch(() => {});
  router.push(n.request_id ? `/request/${n.request_id}` : '/notifications');
  if (action === UPDATE_ACTION) updateNow();
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const { userId, profile } = useSession();
  const { t, i18n } = useTranslation();
  const [unread, setUnread] = useState(0);
  const [toast, setToast] = useState<AppNotification | null>(null);
  const [tick, setTick] = useState(0);
  const lastSeen = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) { setUnread(0); return; }
    try {
      const n = await api.unreadCount();
      setUnread(n);
      setAppBadge(n);
    } catch { /* hors ligne */ }
  }, [userId]);

  const onNew = useCallback((n: AppNotification) => {
    if (lastSeen.current === n.id) return;
    lastSeen.current = n.id;
    setToast(n);
    setTick((x) => x + 1);
    refresh();
  }, [refresh]);

  // Compteur + arrivée en direct + vérification régulière (au cas où le direct est coupé).
  useEffect(() => {
    if (!userId) { setUnread(0); setToast(null); return; }
    refresh();
    const stop = api.watchNotifications(onNew);
    const timer = setInterval(refresh, 60_000);
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') { refresh(); setTick((x) => x + 1); } });
    return () => { stop(); clearInterval(timer); sub.remove(); };
  }, [userId, refresh, onNew]);

  // Téléphone : enregistrement push dès que le profil existe.
  useEffect(() => {
    if (!userId || !profile) return;
    registerForPush();
  }, [userId, profile?.id]);

  // Le bouton est écrit dans la langue de l'app.
  useEffect(() => { setUpdateButton(t('update.apply')); }, [t, i18n.language]);

  // Site : toucher une notification quand il est déjà ouvert.
  useEffect(() => (userId ? onWebNotificationOpen(openNotification) : undefined), [userId]);

  // Téléphone : toucher une notification ouvre la course ; une notification reçue app ouverte rafraîchit.
  useEffect(() => {
    const N = notificationsModule();
    if (!N) return;
    const go = (r: NotificationResponse) => {
      const data = r.notification.request.content.data as Record<string, unknown> | undefined;
      const id = typeof data?.notification_id === 'string' ? data.notification_id : null;
      const req = typeof data?.request_id === 'string' ? data.request_id : null;
      if (id) openNotification({ id, request_id: req }, r.actionIdentifier);
    };
    const last = N.getLastNotificationResponse();
    // App ouverte en touchant une notification : on attend que la navigation soit prête.
    let coldStart: ReturnType<typeof setTimeout> | undefined;
    if (last && userId) {
      N.clearLastNotificationResponse();
      coldStart = setTimeout(() => go(last), 800);
    }
    const resp = N.addNotificationResponseReceivedListener(go);
    const recv = N.addNotificationReceivedListener((n) => {
      const d = n.request.content.data as Record<string, unknown> | undefined;
      onNew({
        id: String(d?.notification_id ?? n.request.identifier),
        user_id: userId ?? '',
        kind: '',
        request_id: typeof d?.request_id === 'string' ? d.request_id : null,
        title: n.request.content.title ?? '',
        body: n.request.content.body ?? '',
        read_at: null,
        created_at: new Date().toISOString(),
      });
    });
    return () => { if (coldStart) clearTimeout(coldStart); resp.remove(); recv.remove(); };
  }, [userId, onNew]);

  return (
    <Ctx.Provider value={{ unread, toast, dismissToast: () => setToast(null), refresh, tick }}>
      {children}
    </Ctx.Provider>
  );
}

export function useNotifications() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useNotifications outside provider');
  return v;
}
