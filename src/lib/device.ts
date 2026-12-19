import { Platform } from 'react-native';
import { storage } from './storage';

const KEY = 'rayyes-device-id';
let cached: string | null = null;

function randomId() {
  const hex = '0123456789abcdef';
  let s = '';
  for (let i = 0; i < 32; i++) s += hex[Math.floor(Math.random() * 16)];
  return s;
}

// Identifiant propre à cet appareil (ou à ce navigateur), créé une seule fois.
export async function getDeviceId() {
  if (cached) return cached;
  let id = await storage.getItem(KEY);
  if (!id) {
    id = randomId();
    await storage.setItem(KEY, id);
  }
  cached = id;
  return id;
}

export function deviceLabel() {
  return `${Platform.OS} ${String(Platform.Version ?? '')}`.trim();
}
