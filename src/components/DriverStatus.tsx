import React from 'react';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Loading, Notice } from './ui';
import { api } from '@/lib/api';
import { accessUntil } from '@/lib/access';
import { formatDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/useAsync';

/** Véhicule et accès du transporteur : gratuit, abonné ou à payer. Commun aux deux parties de l'app. */
export function useDriverStatus() {
  const { profile } = useSession();
  return useLoad(async () => {
    const [vehicle, sub, payments, settings] = await Promise.all([api.getMyVehicle(), api.getMySubscription(), api.listMyPayments(), api.getSettings()]);
    const access = profile ? accessUntil(settings, profile, sub) : null;
    return {
      vehicle, access, price: settings.price_subscription,
      canSee: !!access && !!vehicle?.validated,
      subPending: payments.some((p) => p.kind === 'subscription' && p.status === 'pending'),
    };
  }, [profile?.id]);
}

export function DriverStatusView({ status }: { status: ReturnType<typeof useDriverStatus> }) {
  const { t } = useTranslation();
  const s = status.data;
  if (!s) return status.loading ? <Loading /> : null;
  return (
    <>
      {!s.vehicle ? (
        <Notice text={t('driver.noVehicle')} tone="warning"><Button title={t('driver.addVehicle')} onPress={() => router.push('/driver/vehicle')} /></Notice>
      ) : !s.vehicle.validated ? (
        <Notice text={t('driver.vehiclePending')} tone="warning"><Button variant="ghost" title={t('vehicle.title')} onPress={() => router.push('/driver/vehicle')} /></Notice>
      ) : null}
      {s.access ? (
        <Notice text={t(s.access.free ? 'driver.freeUntil' : 'driver.subUntil', { date: formatDate(s.access.until) })} tone="success" />
      ) : s.subPending ? (
        <Notice text={t('driver.subPending')} tone="info" />
      ) : (
        <Notice text={t('driver.noSub', { n: s.price })} tone="warning">
          <Button title={t('driver.subscribe')} onPress={() => router.push({ pathname: '/pay', params: { kind: 'subscription' } })} />
        </Notice>
      )}
    </>
  );
}

export function DriverStatus() {
  return <DriverStatusView status={useDriverStatus()} />;
}
