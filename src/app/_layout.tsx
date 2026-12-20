import '@/i18n';
import React, { useEffect } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { SessionProvider, useSession } from '@/lib/session';
import { Loading } from '@/components/ui';
import { UpdateBanner } from '@/components/UpdateBanner';
import { NotificationToast } from '@/components/NotificationToast';
import { NotificationsProvider } from '@/lib/notifications';
import { View } from 'react-native';
import { colors } from '@/lib/theme';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Gate() {
  const { ready } = useSession();
  const [fontsLoaded, fontError] = useFonts({
    Cairo_400Regular: require('../../assets/fonts/Cairo_400Regular.ttf'),
    Cairo_600SemiBold: require('../../assets/fonts/Cairo_600SemiBold.ttf'),
    Cairo_700Bold: require('../../assets/fonts/Cairo_700Bold.ttf'),
  });
  // Si une police ne charge pas, l'app s'ouvre quand même avec la police du système.
  const done = ready && (fontsLoaded || !!fontError);
  useEffect(() => { if (done) SplashScreen.hideAsync().catch(() => {}); }, [done]);
  if (!done) return <View style={{ flex: 1, backgroundColor: colors.bg, justifyContent: 'center' }}><Loading /></View>;
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
      <UpdateBanner />
      <NotificationToast />
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <NotificationsProvider>
          <StatusBar style="light" />
          <Gate />
        </NotificationsProvider>
      </SessionProvider>
    </SafeAreaProvider>
  );
}
