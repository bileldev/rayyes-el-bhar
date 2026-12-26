import React, { useImperativeHandle, useRef, useState } from 'react';
import { TurboModuleRegistry, View } from 'react-native';
import type { WebView as WebViewType, WebViewProps } from 'react-native-webview';
import { CardBridge, type CardReaderHandle, type CardReaderProps } from '@/lib/cardReader';
import { SITE_URL } from '@/lib/site';

// Les APK d'avant n'ont pas WebView, mais reçoivent quand même ce code par mise à jour :
// le charger sans vérifier arrêterait l'app. Elles gardent la lecture en ligne.
const WebView: React.ComponentType<WebViewProps & { ref?: React.Ref<WebViewType> }> | null = TurboModuleRegistry.get('RNCWebViewModule')
  ? (require('react-native-webview') as typeof import('react-native-webview')).WebView
  : null;

/** App : la page de lecture est ouverte dans une WebView invisible, à la première photo seulement. */
export function CardReader({ ref, onPreparing }: CardReaderProps & { ref?: React.Ref<CardReaderHandle> }) {
  const [on, setOn] = useState(false);
  const web = useRef<WebViewType>(null);
  const bridge = useRef(new CardBridge());

  // Page arrêtée ou injoignable : la prochaine photo repart avec une page neuve.
  const stop = () => {
    const old = bridge.current;
    bridge.current = new CardBridge();
    setOn(false);
    old.fail();
  };

  useImperativeHandle(ref, () => ({
    async read(photo, side) {
      if (!WebView) throw new Error('reader_unavailable');
      setOn(true);
      const b = bridge.current;
      onPreparing(!b.isReady);
      try {
        return await b.read(photo, side, (r) => {
          onPreparing(false);
          web.current?.injectJavaScript(`window.readCardGrise(${JSON.stringify(r)}); true;`);
        });
      } finally { onPreparing(false); }
    },
  }), [onPreparing]);

  if (!on || !WebView) return null;
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', width: 1, height: 1, opacity: 0.01, overflow: 'hidden' }}>
      <WebView
        ref={web}
        source={{ uri: `${SITE_URL}/ocr/` }}
        originWhitelist={[SITE_URL]}
        onMessage={(e) => { try { bridge.current.onReply(JSON.parse(e.nativeEvent.data)); } catch { /* message inconnu */ } }}
        onError={stop}
        onHttpError={(e) => { if (e.nativeEvent.url.endsWith('/ocr/')) stop(); }}
        onRenderProcessGone={stop}
        onContentProcessDidTerminate={stop}
      />
    </View>
  );
}
