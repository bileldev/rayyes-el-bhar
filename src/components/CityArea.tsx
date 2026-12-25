import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Chip, Field, Row, Text } from './ui';
import { cities, cityName } from '@/lib/cities';
import { colors, radius } from '@/lib/theme';
import type { Lang } from '@/lib/types';

/** Ville (liste) + cité (texte libre), comme sur la fiche. */
export function CityArea({ label, city, area, onCity, onArea, anyLabel, error }: {
  label: string; city: string | null; area: string; onCity: (c: string | null) => void; onArea: (a: string) => void;
  /** Si présent, on peut ne pas choisir de ville. */ anyLabel?: string; error?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const [open, setOpen] = useState(false);
  const pick = (c: string | null) => { onCity(c); setOpen(false); };
  return (
    <View>
      <Text weight="bold" style={{ fontSize: 16, marginBottom: 6 }}>{label}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text weight="semibold" style={{ fontSize: 14, marginBottom: 6 }}>{t('general.city')}</Text>
          <Pressable
            accessibilityRole="button" accessibilityLabel={`${label}, ${t('general.city')}`} accessibilityState={{ expanded: open }}
            onPress={() => setOpen(!open)}
            style={{ minHeight: 50, borderWidth: 1, borderColor: error ? colors.danger : colors.border, borderRadius: radius, paddingHorizontal: 14, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}
          >
            <Text style={{ fontSize: 16, color: city ? colors.text : colors.muted }}>{city ? cityName(city, lang) : anyLabel ?? t('general.choose')}</Text>
            <Text style={{ color: colors.muted }}>{open ? '▴' : '▾'}</Text>
          </Pressable>
        </View>
        <View style={{ flex: 1 }}>
          <Field label={t('general.area')} value={area} onChangeText={onArea} />
        </View>
      </View>
      {error && <Text style={{ color: colors.danger, fontSize: 14 }}>{t('common.required')}</Text>}
      {open && (
        <Row style={{ marginBottom: 14 }}>
          {anyLabel && <Chip label={anyLabel} selected={!city} onPress={() => pick(null)} />}
          {cities.map((c) => <Chip key={c} label={cityName(c, lang)} selected={city === c} onPress={() => pick(c)} />)}
        </Row>
      )}
    </View>
  );
}
