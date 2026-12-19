import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, ErrorText, Loading, Notice, Row, Screen, Text } from '@/components/ui';
import { RequestCard } from '@/components/RequestCard';
import { PlaceInput } from '@/components/PlaceInput';
import { ProfileLink } from '@/components/HeaderLinks';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/useAsync';
import { formatDate, todayISO } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { RequestFilters } from '@/lib/types';

export default function DriverHome() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const [tab, setTab] = useState<'search' | 'mine'>('search');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [date, setDate] = useState<string | undefined>(undefined);
  const [coldOnly, setColdOnly] = useState(false);
  const [filters, setFilters] = useState<RequestFilters>({});

  const status = useLoad(async () => {
    const [vehicle, sub, payments] = await Promise.all([api.getMyVehicle(), api.getMySubscription(), api.listMyPayments()]);
    const active = !!sub && new Date(sub.ends_at).getTime() > Date.now();
    return { vehicle, sub, active, subPending: payments.some((p) => p.kind === 'subscription' && p.status === 'pending') };
  });
  const list = useLoad(() => (tab === 'search' ? api.searchOpenRequests(filters) : api.listMyTrips()), [tab, filters]);

  if (!profile) return <Redirect href="/" />;
  const s = status.data;
  const canSee = s && s.active && s.vehicle?.validated;
  const dates = [undefined, todayISO(0), todayISO(1), todayISO(2)];

  return (
    <Screen title={t('driver.title')} right={<ProfileLink />}>
      {status.loading && !s ? <Loading /> : s && (
        <>
          {!s.vehicle ? (
            <Notice text={t('driver.noVehicle')} tone="warning"><Button title={t('driver.addVehicle')} onPress={() => router.push('/driver/vehicle')} /></Notice>
          ) : !s.vehicle.validated ? (
            <Notice text={t('driver.vehiclePending')} tone="warning"><Button variant="ghost" title={t('vehicle.title')} onPress={() => router.push('/driver/vehicle')} /></Notice>
          ) : null}
          {s.active ? (
            <Notice text={t('driver.subUntil', { date: formatDate(s.sub!.ends_at) })} tone="success" />
          ) : s.subPending ? (
            <Notice text={t('driver.subPending')} tone="info" />
          ) : (
            <Notice text={t('driver.noSub', { n: 10 })} tone="warning">
              <Button title={t('driver.subscribe')} onPress={() => router.push({ pathname: '/pay', params: { kind: 'subscription' } })} />
            </Notice>
          )}
        </>
      )}

      <Row>
        <Chip label={t('driver.title')} selected={tab === 'search'} onPress={() => setTab('search')} />
        <Chip label={t('driver.myTrips')} selected={tab === 'mine'} onPress={() => setTab('mine')} />
        {s?.vehicle && <Chip label={t('vehicle.title')} onPress={() => router.push('/driver/vehicle')} />}
      </Row>

      {tab === 'search' && canSee && (
        <Card>
          <PlaceInput label={t('form.from')} value={from} onChange={setFrom} />
          <PlaceInput label={t('form.to')} value={to} onChange={setTo} />
          <Row>
            {dates.map((d) => (
              <Chip key={d ?? 'any'} label={d ? formatDate(d + 'T12:00:00') : t('driver.anyDate')} selected={date === d} onPress={() => setDate(d)} />
            ))}
          </Row>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
            <Text weight="semibold">{t('driver.coldOnly')}</Text>
            <Switch value={coldOnly} onValueChange={setColdOnly} trackColor={{ true: colors.turquoise }} accessibilityLabel={t('driver.coldOnly')} />
          </View>
          <Button title={t('driver.search')} onPress={() => setFilters({ from: from.trim() || undefined, to: to.trim() || undefined, date, coldOnly })} />
        </Card>
      )}

      <ErrorText error={list.error} />
      {(tab === 'mine' || canSee) && (list.loading && !list.data ? <Loading /> : list.data && list.data.length === 0 ? (
        <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 12 }}>{t('driver.empty')}</Text>
      ) : list.data?.map((r) => <RequestCard key={r.id} r={r} />))}
    </Screen>
  );
}
