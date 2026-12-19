import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Chip, Field, Row, Text } from './ui';
import { api } from '@/lib/api';
import { locName } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { Lang, Location } from '@/lib/types';

// Saisie libre d'un lieu + suggestions de ports (filtrées par ce qui est tapé).
export function PlaceInput({ label, value, onChange, error }: { label: string; value: string; onChange: (v: string) => void; error?: string | null }) {
  const { t, i18n } = useTranslation();
  const [locs, setLocs] = useState<Location[]>([]);
  const lang = i18n.language as Lang;
  useEffect(() => { api.listLocations().then(setLocs).catch(() => setLocs([])); }, []);
  const q = value.trim().toLowerCase();
  const matches = locs
    .filter((l) => !q || l.name_ar.includes(value.trim()) || l.name_fr.toLowerCase().includes(q) || l.governorate.toLowerCase().includes(q))
    .filter((l) => locName(l, lang) !== value)
    .slice(0, 6);
  return (
    <View>
      <Field label={label} hint={t('form.placeHint')} value={value} onChangeText={onChange} error={error} />
      {matches.length > 0 && (
        <View style={{ marginTop: -6, marginBottom: 12, gap: 6 }}>
          <Text style={{ color: colors.muted, fontSize: 13 }}>{t('form.suggested')}</Text>
          <Row>{matches.map((l) => <Chip key={l.id} label={locName(l, lang)} onPress={() => onChange(locName(l, lang))} />)}</Row>
        </View>
      )}
    </View>
  );
}
