import React from 'react';
import { Image, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from './ui';
import { colors, radius } from '@/lib/theme';

export type Section = 'general' | 'fishing';

/** Une partie de l'app : transport général ou رَيِّس البحار (pêche). */
export function SectionCard({ section, desc, onPress }: { section: Section; desc: string; onPress?: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: radius, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}>
        {section === 'fishing' ? (
          <Image source={require('../../assets/brand/icone-app.png')} style={{ width: 60, height: 60, borderRadius: 14 }} />
        ) : (
          <View style={{ width: 60, height: 60, borderRadius: 14, backgroundColor: colors.turquoise + '33', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 30, lineHeight: 42 }}>🚚</Text>
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight="bold" style={{ fontSize: 18 }}>{t(`section.${section}`)}</Text>
          <Text style={{ color: colors.muted, fontSize: 14 }}>{desc}</Text>
        </View>
      </View>
    </Pressable>
  );
}
