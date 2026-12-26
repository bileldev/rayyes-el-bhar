import { Platform } from 'react-native';
import { api } from './api';
import { apiUrl } from './site';

/**
 * Notifications du téléphone pour le site (iPhone : iOS 16.4 ou plus, site ajouté à l'écran d'accueil).
 * - ask : on peut demander l'autorisation
 * - install : iPhone dans Safari, il faut d'abord ajouter le site à l'écran d'accueil
 * - denied : refusé, à changer dans les réglages du téléphone
 * - on : activé
 * - none : pas possible ici (app Android, ancien navigateur)
 */
export type WebPushState = 'ask' | 'install' | 'denied' | 'on' | 'none';

export function webPushState(): WebPushState {
  if (Platform.OS !== 'web' || api.mode === 'demo' || typeof navigator === 'undefined') return 'none';
  if ('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window) {
    return { default: 'ask', granted: 'on', denied: 'denied' }[Notification.permission] as WebPushState;
  }
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  return iphone && !window.matchMedia('(display-mode: standalone)').matches ? 'install' : 'none';
}

const bytes = (b64: string) => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const sameKey = (a: ArrayBuffer | null, b: Uint8Array) => !!a && new Uint8Array(a).join() === b.join();

/** Abonne cet appareil et l'enregistre pour la personne connectée. Renvoie son adresse d'envoi. */
export async function subscribeWebPush(): Promise<string> {
  const { key } = await (await fetch(apiUrl('/api/push/key'))).json();
  if (!key) throw new Error('push_unavailable');
  const appKey = bytes(key);
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub.options.applicationServerKey, appKey)) { await sub.unsubscribe(); sub = null; }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: appKey });
  const { p256dh, auth } = sub.toJSON().keys!;
  await api.registerWebPush(sub.endpoint, p256dh, auth);
  return sub.endpoint;
}

/** À appeler directement depuis un bouton : l'iPhone refuse la demande sinon. */
export const askWebPush = () => Notification.requestPermission();

/** Toucher une notification quand le site est déjà ouvert. */
export function onWebNotificationOpen(cb: (n: { id: string; request_id: string | null }, action?: string) => void) {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.serviceWorker) return () => {};
  const f = (e: MessageEvent) => {
    if (e.data?.type === 'open-notification' && e.data.notification_id) cb({ id: e.data.notification_id, request_id: e.data.request_id ?? null }, e.data.action);
  };
  navigator.serviceWorker.addEventListener('message', f);
  return () => navigator.serviceWorker.removeEventListener('message', f);
}
