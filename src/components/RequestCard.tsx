import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Card, Route, StatusBadge, Text } from './ui';
import { colors } from '@/lib/theme';
import { formatDateTime } from '@/lib/format';
import type { TransportRequest } from '@/lib/types';

export function RequestCard({ r }: { r: TransportRequest }) {
  const { t } = useTranslation();
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/request/${r.id}`)}>
      {({ pressed }) => (
        <Card style={{ opacity: pressed ? 0.85 : 1 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <Text weight="bold" style={{ fontSize: 16, flex: 1 }}>{t(`cargo.${r.cargo_type}`)}{r.weight_kg ? ` · ${t('common.kg', { n: r.weight_kg })}` : ''}</Text>
            <StatusBadge status={r.status} />
          </View>
          {r.pending_status && (
            <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.sun + '33' }}>
              <Text weight="semibold" style={{ color: colors.warning, fontSize: 13 }}>⏳ {t('request.awaiting', { status: t(`status.${r.pending_status}`) })}</Text>
            </View>
          )}
          <Route from={r.from_label} to={r.to_label} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ color: colors.muted }}>{formatDateTime(r.pickup_at)}</Text>
            <Text weight="semibold" style={{ color: colors.navyLight }}>
              {r.needs_cold ? '❄︎ ' : ''}{r.proposed_price ? t('common.dt', { n: r.proposed_price }) : ''}
            </Text>
          </View>
        </Card>
      )}
    </Pressable>
  );
}
