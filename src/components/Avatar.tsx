import React from 'react';
import { Image, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from './ui';
import { colors } from '@/lib/theme';

/** Photo de profil, ou la première lettre du nom. */
export function Avatar({ uri, name, size = 48 }: { uri?: string | null; name: string; size?: number }) {
  const { t } = useTranslation();
  const box = { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.border };
  if (uri) return <Image source={{ uri }} style={box} accessibilityLabel={t('profile.photo')} />;
  return (
    <View style={[box, { backgroundColor: colors.navy + '18', alignItems: 'center', justifyContent: 'center' }]}>
      <Text weight="bold" style={{ color: colors.navy, fontSize: size * 0.42, lineHeight: size * 0.62 }}>{name.trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}
