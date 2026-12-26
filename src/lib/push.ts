import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { api } from './api';
import { subscribeWebPush, webPushState } from './webPush';

type NotificationsModule = typeof import('expo-notifications');

// Numéro du projet Expo (bilel68s-team/rayyes-el-bhar), utilisé pour le jeton push.
const EXPO_PROJECT_ID = '89440613-65b5-4a71-8df2-d9943f4ddd4e';

let mod: NotificationsModule | null | undefined;
let myToken: string | null = null;

/**
 * expo-notifications seulement si l'app installée le contient.
 * Les anciennes APK (sans ce module) reçoivent quand même les mises à jour à distance :
 * elles gardent la boîte de notifications dans l'app, sans les notifications du téléphone.
 */
export function notificationsModule(): NotificationsModule | null {
  if (mod !== undefined) return mod;
  mod = null;
  if (Platform.OS === 'web' || !requireOptionalNativeModule('ExpoPushTokenManager')) return mod;
  try {
    mod = require('expo-notifications') as NotificationsModule;
    // App ouverte : la bannière de l'app s'affiche à la place de celle du système.
    mod.setNotificationHandler({
      handleNotification: async () => ({
        shouldPlaySound: true, shouldSetBadge: true, shouldShowBanner: false, shouldShowList: true,
      }),
    });
  } catch {
    mod = null;
  }
  return mod;
}

/**
 * Demande l'autorisation puis enregistre ce téléphone pour l'utilisateur connecté.
 * Sur le site, l'autorisation se demande avec un bouton (PushPrompt) : ici, on enregistre seulement si elle est donnée.
 */
export async function registerForPush(): Promise<'ok' | 'denied' | 'unavailable'> {
  if (webPushState() === 'on') {
    try {
      myToken = await subscribeWebPush();
      return 'ok';
    } catch (e) {
      console.warn('web push registration failed', e);
      return 'unavailable';
    }
  }
  const N = notificationsModule();
  if (!N) return 'unavailable';
  try {
    if (Platform.OS === 'android') {
      await N.setNotificationChannelAsync('default', {
        name: 'Rayyes Ettrik',
        importance: N.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#3FC1C9',
      });
    }
    let { status } = await N.getPermissionsAsync();
    if (status !== 'granted') status = (await N.requestPermissionsAsync()).status;
    if (status !== 'granted') return 'denied';
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? EXPO_PROJECT_ID;
    const token = (await N.getExpoPushTokenAsync({ projectId })).data;
    await api.registerPushToken(token, Platform.OS);
    myToken = token;
    return 'ok';
  } catch (e) {
    // Par exemple : Firebase pas encore configuré pour Android. La boîte dans l'app marche quand même.
    console.warn('push registration failed', e);
    return 'unavailable';
  }
}

/** Bouton de la notification « Nouvelle version disponible » (même nom dans la migration 0011 et public/sw.js). */
export const UPDATE_ACTION = 'update';
export async function setUpdateButton(title: string) {
  try {
    await notificationsModule()?.setNotificationCategoryAsync('app_update', [
      { identifier: UPDATE_ACTION, buttonTitle: title, options: { opensAppToForeground: true } },
    ]);
  } catch { /* la notification arrive quand même, sans bouton */ }
}

/** À la déconnexion : ce téléphone ne reçoit plus les notifications de ce compte. */
export async function unregisterPush() {
  if (!myToken) return;
  try { await api.unregisterPushToken(myToken); } catch { /* hors ligne */ }
  myToken = null;
  await setAppBadge(0);
}

export async function setAppBadge(n: number) {
  if (Platform.OS === 'web') {
    if (typeof navigator !== 'undefined') navigator.setAppBadge?.(n).catch(() => {});
    return;
  }
  try { await notificationsModule()?.setBadgeCountAsync(n); } catch { /* rien */ }
}
