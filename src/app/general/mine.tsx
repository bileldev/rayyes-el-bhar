import React, { useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, ErrorText, Loading, Route, Screen, Text, errMsg } from '@/components/ui';
import { DriverStatus } from '@/components/DriverStatus';
import { api } from '@/lib/api';
import { placeName } from '@/lib/cities';
import { formatDate, todayISO } from '@/lib/format';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import { useLoad } from '@/lib/useAsync';
import type { Lang } from '@/lib/types';

// Transporteur : ses disponibilités publiées.
export default function MyAvailabilities() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const { profile } = useSession();
  const { data, loading, error, reload } = useLoad(async () => {
    const [items, vehicle, pays] = await Promise.all([api.listMyAvailabilities(), api.getMyVehicle(), api.listMyPayments()]);
    return { items, vehicle, paying: pays.filter((p) => p.kind === 'availability' && p.status === 'pending').map((p) => p.availability_id) };
  });
  const [err, setErr] = useState<string | null>(null);
  if (profile?.role !== 'driver') return <Redirect href="/" />;

  const cancel = async (id: string) => {
    setErr(null);
    try { await api.cancelAvailability(id); await reload(); } catch (e) { setErr(errMsg(e)); }
  };
  const today = todayISO(0);

  return (
    <Screen title={t('section.general')} back>
      <DriverStatus />
      {data?.vehicle && <Button title={`+ ${t('general.publish')}`} onPress={() => router.push('/general/edit')} />}
      <Text weight="bold" style={{ fontSize: 18 }}>{t('general.mine')}</Text>
      <ErrorText error={error ?? err} />
      {loading && !data ? <Loading /> : data?.items.length === 0 && <Text style={{ color: colors.muted }}>{t('general.noneYet')}</Text>}
      {data?.items.map((a) => {
        const past = a.day < today;
        const state = past ? 'past' : a.status === 'published' ? 'published' : data.paying.includes(a.id) ? 'paying' : 'pending_payment';
        return (
          <Card key={a.id} style={{ opacity: past ? 0.6 : 1 }}>
            <Text weight="semibold" style={{ fontSize: 13, color: state === 'published' ? colors.success : past ? colors.muted : colors.warning }}>{t(`general.state.${state}`)}</Text>
            <Route from={placeName(a.from_city, a.from_area, lang)} to={placeName(a.to_city, a.to_area, lang)} bold />
            <Text style={{ color: colors.muted }}>{t(`vehicleType.${a.category}`)} · {formatDate(a.day + 'T12:00:00')}{a.leave_at ? ` · ${a.leave_at.slice(0, 5)}` : ''}</Text>
            {a.notes && <Text>{a.notes}</Text>}
            {state === 'pending_payment' && (
              <Button title={t('general.payToPublish')} onPress={() => router.push({ pathname: '/pay', params: { kind: 'availability', availability: a.id } })} />
            )}
            {!past && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button style={{ flex: 1 }} variant="secondary" title={t('general.update')} onPress={() => router.push({ pathname: '/general/edit', params: { id: a.id } })} />
                <Button style={{ flex: 1 }} variant="ghost" title={t('general.remove')} onPress={() => cancel(a.id)} />
              </View>
            )}
          </Card>
        );
      })}
    </Screen>
  );
}
