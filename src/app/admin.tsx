import React, { useState } from 'react';
import { View } from 'react-native';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Avatar } from '@/components/Avatar';
import { PhotoStrip } from '@/components/PhotoStrip';
import { Button, Card, Chip, ErrorText, Loading, Notice, Row, Screen, Text, errMsg } from '@/components/ui';
import { ProfileLink } from '@/components/HeaderLinks';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/useAsync';
import { formatDateTime, ltr } from '@/lib/format';
import { colors } from '@/lib/theme';
import { vehiclePhotos } from '@/lib/types';

// Notification « Nouvelle version disponible », envoyée après une confirmation.
function AnnounceUpdate() {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    setBusy(true); setError(null);
    try { setSent(await api.adminAnnounceUpdate()); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); setAsking(false); }
  };
  return (
    <Card>
      <Text weight="bold" style={{ fontSize: 17 }}>{t('admin.updateTitle')}</Text>
      <Text style={{ color: colors.muted }}>{t('admin.updateHelp')}</Text>
      {sent != null ? <Notice tone="success" text={t('admin.updateSent', { n: sent })} /> : asking ? (
        <>
          <Text weight="semibold">{t('admin.updateConfirm')}</Text>
          <Row>
            <Button title={t('admin.updateSend')} onPress={send} loading={busy} style={{ flex: 1 }} />
            <Button variant="ghost" title={t('common.cancel')} onPress={() => setAsking(false)} disabled={busy} style={{ flex: 1 }} />
          </Row>
        </>
      ) : <Button title={t('admin.updateNotify')} onPress={() => { setError(null); setAsking(true); }} />}
      <ErrorText error={error} />
    </Card>
  );
}

export default function Admin() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const [tab, setTab] = useState<'payments' | 'drivers' | 'stats' | 'update'>('payments');
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const { data, loading, reload } = useLoad(async () => {
    if (tab === 'payments') return { kind: 'payments' as const, items: await api.adminPendingPayments() };
    if (tab === 'drivers') return { kind: 'drivers' as const, items: await api.adminDrivers() };
    if (tab === 'update') return { kind: 'update' as const };
    return { kind: 'stats' as const, stats: await api.adminStats() };
  }, [tab]);

  if (profile?.role !== 'admin') return <Redirect href="/" />;

  const act = async (id: string, fn: () => Promise<void>) => {
    setBusyId(id); setError(null);
    try { await fn(); await reload(); } catch (e) { setError(errMsg(e)); } finally { setBusyId(null); }
  };

  return (
    <Screen title={t('admin.title')} right={<ProfileLink />}>
      <Row>
        <Chip label={t('admin.payments')} selected={tab === 'payments'} onPress={() => setTab('payments')} />
        <Chip label={t('admin.drivers')} selected={tab === 'drivers'} onPress={() => setTab('drivers')} />
        <Chip label={t('admin.stats')} selected={tab === 'stats'} onPress={() => setTab('stats')} />
        <Chip label={t('admin.update')} selected={tab === 'update'} onPress={() => setTab('update')} />
      </Row>
      <ErrorText error={error} />
      {loading && (!data || data.kind !== tab) ? <Loading /> : null}

      {data?.kind === 'payments' && tab === 'payments' && (data.items.length === 0
        ? <Text style={{ color: colors.muted, textAlign: 'center' }}>{t('admin.noPayments')}</Text>
        : data.items.map((p) => (
          <Card key={p.id}>
            <Text weight="bold">{p.user?.full_name ?? '—'} · {ltr(p.user?.phone ?? '')}</Text>
            <Text>{t(p.kind === 'subscription' ? 'pay.subscription' : p.kind === 'availability' ? 'pay.availabilityFee' : 'pay.requestFee')} · {t('common.dt', { n: p.amount })}</Text>
            <Text style={{ color: colors.muted }}>{t(`pay.${p.method}`)} · {p.reference} · {formatDateTime(p.created_at)}</Text>
            <Row>
              <Button title={t('admin.approve')} onPress={() => act(p.id, () => api.adminReviewPayment(p.id, true))} loading={busyId === p.id} style={{ flex: 1 }} />
              <Button variant="ghost" title={t('admin.reject')} onPress={() => act(p.id, () => api.adminReviewPayment(p.id, false))} disabled={busyId === p.id} style={{ flex: 1 }} />
            </Row>
          </Card>
        )))}

      {data?.kind === 'drivers' && tab === 'drivers' && (data.items.length === 0
        ? <Text style={{ color: colors.muted, textAlign: 'center' }}>{t('admin.noDrivers')}</Text>
        : data.items.map(({ profile: d, vehicle: v }) => (
          <Card key={v.id}>
            <Row style={{ alignItems: 'center' }}><Avatar uri={d.avatar_url} name={d.full_name} size={44} /><Text weight="bold">{d.full_name} · {ltr(d.phone)}</Text></Row>
            <Text>{t(`vehicleType.${v.type}`)}{v.model ? ` · ${ltr(v.model)}` : ''}{v.capacity_kg ? ` · ${t('common.kg', { n: v.capacity_kg })}` : ''} · {ltr(v.plate)}</Text>
            {v.tax_id ? <Text>{t('vehicle.taxId')} : {v.tax_id}</Text> : null}
            <PhotoStrip photos={vehiclePhotos(v)} />
            {v.doc_note ? <Text style={{ color: colors.muted }}>{v.doc_note}</Text> : null}
            <Text weight="semibold" style={{ color: v.validated ? colors.success : colors.warning }}>{v.validated ? t('vehicle.validated') : t('vehicle.notValidated')}</Text>
            <Button variant={v.validated ? 'ghost' : 'primary'} title={v.validated ? t('admin.unvalidate') : t('admin.validate')} onPress={() => act(v.id, () => api.adminValidateVehicle(v.id, !v.validated))} loading={busyId === v.id} />
          </Card>
        )))}

      {tab === 'update' && <AnnounceUpdate />}

      {data?.kind === 'stats' && tab === 'stats' && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {([
            ['statDrivers', data.stats.drivers], ['statPatrons', data.stats.patrons], ['statOpen', data.stats.open],
            ['statDelivered', data.stats.delivered], ['statRevenue', t('common.dt', { n: data.stats.revenue })],
          ] as const).map(([k, v]) => (
            <Card key={k} style={{ flexGrow: 1, minWidth: 140 }}>
              <Text style={{ color: colors.muted, fontSize: 13 }}>{t(`admin.${k}`)}</Text>
              <Text weight="bold" style={{ fontSize: 24, color: colors.navy }}>{String(v)}</Text>
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}
