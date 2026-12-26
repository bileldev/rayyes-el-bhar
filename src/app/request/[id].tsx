import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, ErrorText, Loading, Notice, Route, Row, Screen, StatusBadge, Text, callPhone, errMsg } from '@/components/ui';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useNotifications } from '@/lib/notifications';
import { useLoad } from '@/lib/useAsync';
import { formatDateTime, ltr } from '@/lib/format';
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
    const settings = await api.getSettings();
    const rated = r.status === 'delivered' ? await api.hasRated(r.id) : false;
    return { r, other, rated, price: settings.price_request, payPending: pays.some((p) => p.request_id === r.id && p.status === 'pending') };
  }, [id, profile?.id]);

  // Recharge quand une notification arrive (par exemple : le patron vient de confirmer).
  const { tick, refresh: refreshUnread } = useNotifications();
  useEffect(() => { if (tick) reload(); }, [tick]);
  // Ouvrir la course marque ses notifications comme lues.
  useEffect(() => {
    api.listNotifications()
      .then((ns) => ns.filter((n) => n.request_id === id && !n.read_at).map((n) => n.id))
      .then((ids) => (ids.length ? api.markNotificationsRead(ids).then(refreshUnread) : undefined))
      .catch(() => {});
  }, [id, tick]);

  const act = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); await reload(); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  if (loading && !data) return <Screen title={t('request.title')} back><Loading /></Screen>;
  if (!data) return <Screen title={t('request.title')} back><Notice text={t('request.notFound')} tone="warning" /></Screen>;
  const { r, other, rated, price, payPending } = data;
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
          <Row style={{ alignItems: 'center' }}>
            <Avatar uri={other.avatar_url} name={other.full_name} />
            <Text weight="bold" style={{ fontSize: 17 }}>{other.full_name}</Text>
          </Row>
          <Text>{ltr(other.phone)}{other.rating_avg ? `  ·  ★ ${other.rating_avg}` : ''}</Text>
          <Button variant="secondary" title={`${t('request.call')} ${ltr(other.phone)}`} onPress={() => callPhone(other.phone)} />
        </Card>
      )}

      <ErrorText error={error} />

      {isPatron && r.status === 'pending_payment' && (payPending
        ? <Notice text={t('request.paymentPending')} />
        : <Button title={t('patron.payToPublish', { n: price })} onPress={() => router.push({ pathname: '/pay', params: { kind: 'request', request: r.id } })} />)}
      {isPatron && ['pending_payment', 'open'].includes(r.status) && (
        <Button variant="ghost" title={t('request.cancel')} onPress={() => setStatus('cancelled')} loading={busy} />
      )}

      {!isPatron && !isDriver && r.status === 'open' && profile?.role === 'driver' && (
        <Button title={t('driver.accept')} onPress={() => act(() => api.acceptRequest(r.id))} loading={busy} />
      )}
      {isPatron && r.pending_status && (
        <Card style={{ borderWidth: 2, borderColor: colors.sun }}>
          <Text weight="bold" style={{ fontSize: 16 }}>
            {t(r.pending_status === 'en_route' ? 'request.confirmEnRouteQ' : 'request.confirmDeliveredQ', { name: other?.full_name ?? t('request.driver') })}
          </Text>
          {r.pending_at && <Text style={{ color: colors.muted, fontSize: 13 }}>{formatDateTime(r.pending_at)}</Text>}
          <Button title={t('request.confirmYes')} onPress={() => act(() => api.confirmStatus(r.id, true))} loading={busy} />
          <Button variant="ghost" title={t('request.confirmNo')} onPress={() => act(() => api.confirmStatus(r.id, false))} disabled={busy} />
        </Card>
      )}

      {isDriver && r.pending_status && (
        <Notice text={t('request.waitingPatron', { status: t(`status.${r.pending_status}`) })} tone="info" />
      )}
      {isDriver && !r.pending_status && r.status === 'accepted' && <Button title={t('request.markEnRoute')} onPress={() => setStatus('en_route')} loading={busy} />}
      {isDriver && r.pending_status !== 'delivered' && ['accepted', 'en_route'].includes(r.status) && (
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
