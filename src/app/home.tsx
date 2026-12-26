import React from 'react';
import { Redirect, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Notice, Screen } from '@/components/ui';
import { SectionCard } from '@/components/SectionCard';
import { ProfileLink } from '@/components/HeaderLinks';
import { NewAppNotice } from '@/components/NewAppNotice';
import { PushPrompt } from '@/components/PushPrompt';
import { api } from '@/lib/api';
import { isFreePeriod } from '@/lib/access';
import { formatDate } from '@/lib/format';
import { useSession } from '@/lib/session';
import { useLoad } from '@/lib/useAsync';

export default function Home() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const { data: settings } = useLoad(() => api.getSettings());
  if (!profile || profile.role === 'admin') return <Redirect href="/" />;
  const driver = profile.role === 'driver';
  const r = driver ? 'Driver' : 'Client';
  return (
    <Screen right={<ProfileLink />}>
      {settings && isFreePeriod(settings) && <Notice tone="success" text={t('home.free', { date: formatDate(settings.free_until + 'T12:00:00') })} />}
      <NewAppNotice />
      <SectionCard section="general" desc={t(`section.general${r}`)} onPress={() => router.push(driver ? '/general/mine' : '/general')} />
      <SectionCard section="fishing" desc={t(`section.fishing${r}`)} onPress={() => router.push(driver ? '/driver' : '/patron')} />
      <PushPrompt onlyAsk />
    </Screen>
  );
}
