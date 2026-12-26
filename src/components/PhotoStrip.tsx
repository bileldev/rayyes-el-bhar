import React from 'react';
import { Image, ScrollView } from 'react-native';
import { useTranslation } from 'react-i18next';
import { colors, radius } from '@/lib/theme';

/** Photos du véhicule : une seule en grand, plusieurs à faire défiler. */
export function PhotoStrip({ photos, height = 190 }: { photos: string[]; height?: number }) {
  const { t } = useTranslation();
  const label = (i: number) => (photos.length > 1 ? `${t('vehicle.photo')} ${i + 1}/${photos.length}` : t('vehicle.photo'));
  const base = { height, borderRadius: radius, backgroundColor: colors.border };
  if (!photos.length) return null;
  if (photos.length === 1) return <Image source={{ uri: photos[0] }} style={[base, { width: '100%' }]} accessibilityLabel={label(0)} />;
  return (
    <ScrollView horizontal contentContainerStyle={{ gap: 8 }} style={{ flexGrow: 0 }}>
      {photos.map((uri, i) => <Image key={uri + i} source={{ uri }} style={[base, { width: height * 1.35 }]} accessibilityLabel={label(i)} />)}
    </ScrollView>
  );
}
