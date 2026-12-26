import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, ErrorText, Loading, Row, Screen, Text } from '@/components/ui';
import { RequestCard } from '@/components/RequestCard';
import { DriverStatusView, useDriverStatus } from '@/components/DriverStatus';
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

  const status = useDriverStatus();
  const list = useLoad(() => (tab === 'search' ? api.searchOpenRequests(filters) : api.listMyTrips()), [tab, filters]);

  if (!profile) return <Redirect href="/" />;
  const s = status.data;
  const canSee = s?.canSee;
  const dates = [undefined, todayISO(0), todayISO(1), todayISO(2)];

  return (
    <Screen title={t('section.fishing')} back right={<ProfileLink />}>
      <DriverStatusView status={status} />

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
