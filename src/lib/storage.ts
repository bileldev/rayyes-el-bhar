import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

// AsyncStorage ne doit pas être touché pendant le rendu serveur du web.
const noop = {
  getItem: async () => null,
  setItem: async () => {},
  removeItem: async () => {},
};

export const storage =
  Platform.OS === 'web' && typeof window === 'undefined' ? noop : AsyncStorage;
