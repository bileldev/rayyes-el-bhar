import React from 'react';
import { Redirect, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, ErrorText, Loading, Screen, Text } from '@/components/ui';
import { RequestCard } from '@/components/RequestCard';
import { ProfileLink } from '@/components/HeaderLinks';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/useAsync';
import { colors } from '@/lib/theme';

export default function PatronHome() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const { data, error, loading } = useLoad(() => api.listMyRequests());
  if (!profile) return <Redirect href="/" />;
  return (
    <Screen title={t('section.fishing')} back right={<ProfileLink />}>
      <Button title={`+ ${t('patron.new')}`} onPress={() => router.push('/patron/new')} />
      <Text weight="bold" style={{ fontSize: 18 }}>{t('patron.title')}</Text>
      <ErrorText error={error} />
      {loading && !data ? <Loading /> : data && data.length === 0 ? (
        <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 20 }}>{t('patron.empty')}</Text>
      ) : data?.map((r) => <RequestCard key={r.id} r={r} />)}
    </Screen>
  );
}
