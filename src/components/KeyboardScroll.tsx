import React, { useEffect, useRef } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, ScrollView, TextInput, ViewStyle, StyleProp } from 'react-native';

// Espace gardé entre le champ en cours et le clavier, pour voir aussi la suite du formulaire.
const MARGIN = 90;

/**
 * Page qui défile et reste au-dessus du clavier.
 * Depuis Android 15, l'écran ne rétrécit plus tout seul quand le clavier s'ouvre : on réserve
 * sa place en bas, puis on remonte le champ en cours s'il est caché.
 */
export function KeyboardScroll({ children, contentContainerStyle }: { children: React.ReactNode; contentContainerStyle?: StyleProp<ViewStyle> }) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);

  useEffect(() => {
    if (Platform.OS === 'web') return; // le navigateur s'en occupe
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = Keyboard.addListener('keyboardDidShow', (e) => {
      const limit = e.endCoordinates.screenY - MARGIN;
      clearTimeout(timer);
      // Laisse d'abord la page prendre sa nouvelle hauteur.
      timer = setTimeout(() => {
        TextInput.State.currentlyFocusedInput()?.measureInWindow((_x, y, _w, h) => {
          const hidden = y + h - limit;
          if (hidden > 0) scroll.current?.scrollTo({ y: offset.current + hidden, animated: true });
        });
      }, 120);
    });
    return () => { clearTimeout(timer); sub.remove(); };
  }, []);

  return (
    <ScrollView
      ref={scroll}
      contentContainerStyle={contentContainerStyle}
      keyboardShouldPersistTaps="handled"
      scrollEventThrottle={16}
      onScroll={(e) => { offset.current = e.nativeEvent.contentOffset.y; }}
    >
      {children}
    </ScrollView>
  );
}

/** Réserve la place du clavier en bas de l'écran. À mettre tout autour de la page. */
export function KeyboardSpace({ children }: { children: React.ReactNode }) {
  return <KeyboardAvoidingView behavior="padding" enabled={Platform.OS !== 'web'} style={{ flex: 1 }}>{children}</KeyboardAvoidingView>;
}
