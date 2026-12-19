import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, ErrorText, Loading, Notice, Route, Screen, StatusBadge, Text, callPhone, errMsg } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/useAsync';
import { formatDateTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { RequestStatus } from '@/lib/types';

function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={{ color: colors.muted, fontSize: 13 }}>{label}</Text>
      <Text weight="semibold">{value}</Text>
    </View>
  );
}

export default function RequestDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { profile } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stars, setStars] = useState(0);

  const { data, loading, reload } = useLoad(async () => {
    const r = await api.getRequest(id);
    if (!r) return null;
    const otherId = profile?.id === r.patron_id ? r.driver_id : r.patron_id;
    const other = otherId && r.driver_id ? await api.getProfile(otherId) : null;
    const pays = profile?.id === r.patron_id ? await api.listMyPayments() : [];
    const rated = r.status === 'delivered' ? await api.hasRated(r.id) : false;
    return { r, other, rated, payPending: pays.some((p) => p.request_id === r.id && p.status === 'pending') };
  }, [id, profile?.id]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); await reload(); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  if (loading && !data) return <Screen title={t('request.title')} back><Loading /></Screen>;
  if (!data) return <Screen title={t('request.title')} back><Notice text={t('request.notFound')} tone="warning" /></Screen>;
  const { r, other, rated, payPending } = data;
  const isPatron = profile?.id === r.patron_id;
  const isDriver = profile?.id === r.driver_id;
  const setStatus = (s: RequestStatus) => act(() => api.setRequestStatus(r.id, s));

  return (
    <Screen title={t('request.title')} back>
      <Card>
        <StatusBadge status={r.status} />
        <View style={{ gap: 2 }}>
          <Text style={{ color: colors.muted, fontSize: 13 }}>{t('request.route')}</Text>
          <Route from={r.from_label} to={r.to_label} bold />
        </View>
        <Line label={t('request.pickup')} value={formatDateTime(r.pickup_at)} />
        <Line label={t('request.load')} value={`${t(`cargo.${r.cargo_type}`)}${r.weight_kg ? ' · ' + t('common.kg', { n: r.weight_kg }) : ''}${r.needs_cold ? ' · ❄︎ ' + t('form.cold') : ''}`} />
        {r.proposed_price != null && <Line label={t('request.price')} value={t('common.dt', { n: r.proposed_price })} />}
        {r.notes && <Line label={t('request.notes')} value={r.notes} />}
      </Card>

      {other && (
        <Card>
          <Text style={{ color: colors.muted, fontSize: 13 }}>{isPatron ? t('request.driver') : t('request.patron')}</Text>
          <Text weight="bold" style={{ fontSize: 17 }}>{other.full_name}</Text>
          <Text>{other.phone}{other.rating_avg ? `  ·  ★ ${other.rating_avg}` : ''}</Text>
          <Button variant="secondary" title={`${t('request.call')} ${other.phone}`} onPress={() => callPhone(other.phone)} />
        </Card>
      )}

      <ErrorText error={error} />

      {isPatron && r.status === 'pending_payment' && (payPending
        ? <Notice text={t('request.paymentPending')} />
        : <Button title={t('patron.payToPublish', { n: 10 })} onPress={() => router.push({ pathname: '/pay', params: { kind: 'request', request: r.id } })} />)}
      {isPatron && ['pending_payment', 'open'].includes(r.status) && (
        <Button variant="ghost" title={t('request.cancel')} onPress={() => setStatus('cancelled')} loading={busy} />
      )}

      {!isPatron && !isDriver && r.status === 'open' && profile?.role === 'driver' && (
        <Button title={t('driver.accept')} onPress={() => act(() => api.acceptRequest(r.id))} loading={busy} />
      )}
      {isDriver && r.status === 'accepted' && <Button title={t('request.markEnRoute')} onPress={() => setStatus('en_route')} loading={busy} />}
      {isDriver && ['accepted', 'en_route'].includes(r.status) && (
        <Button variant="secondary" title={t('request.markDelivered')} onPress={() => setStatus('delivered')} loading={busy} />
      )}

      {(isPatron || isDriver) && r.status === 'delivered' && (rated ? <Notice text={t('request.rated')} tone="success" /> : (
        <Card>
          <Text weight="semibold">{t('request.rate')}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <Pressable key={n} accessibilityRole="button" accessibilityLabel={`${n}/5`} onPress={() => setStars(n)} hitSlop={6} style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 30, color: n <= stars ? colors.sun : colors.border }}>★</Text>
              </Pressable>
            ))}
          </View>
          <Button title={t('request.rate')} disabled={!stars} onPress={() => act(() => api.rateTrip(r.id, stars))} loading={busy} />
        </Card>
      ))}
    </Screen>
  );
}
