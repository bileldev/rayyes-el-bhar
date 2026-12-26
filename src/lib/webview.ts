import { Platform, TurboModuleRegistry } from 'react-native';

/** Les APK d'avant le 26/12/2026 n'ont pas WebView, mais reçoivent quand même les mises à jour du code. */
export const hasWebView = Platform.OS !== 'web' && !!TurboModuleRegistry.get('RNCWebViewModule');

/** Une mise à jour ne peut pas ajouter WebView : il faut installer le nouveau fichier Android. */
export const needsNewApp = Platform.OS === 'android' && !hasWebView;
