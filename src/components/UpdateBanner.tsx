import React from 'react';
import { View } from 'react-native';
import { usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Text, useRtl } from './ui';
import { colors } from '@/lib/theme';
import { applyUpdate, useAutoUpdates, useUpdateState } from '@/lib/updates';

export function UpdateBanner() {
  const { t } = useTranslation();
  const rtl = useRtl();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  useAutoUpdates();
  // L'écran des notifications a déjà son bouton (UpdateStatus).
  if (useUpdateState() !== 'ready' || path === '/notifications') return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        position: 'absolute', left: 12, right: 12, bottom: 12 + insets.bottom, direction: rtl ? 'rtl' : 'ltr',
        backgroundColor: colors.navyDark, borderRadius: 14, padding: 12, gap: 10,
        flexDirection: 'row', alignItems: 'center', maxWidth: 696, alignSelf: 'center',
      }}
    >
      <Text style={{ color: '#fff', flex: 1 }}>{t('update.ready')}</Text>
      <Button variant="secondary" title={t('update.apply')} onPress={applyUpdate} style={{ minHeight: 44 }} />
    </View>
  );
}
