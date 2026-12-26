import React from 'react';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Avatar } from '@/components/Avatar';
import { Button, Card, Screen, Text } from '@/components/ui';
import { LangSwitch } from '@/components/LangSwitch';
import { api } from '@/lib/api';
import { cityName } from '@/lib/cities';
import { ltr } from '@/lib/format';
import { unregisterPush } from '@/lib/push';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';

export default function ProfileScreen() {
  const { t } = useTranslation();
  const { profile, lang } = useSession();
  const roleLabel = profile?.role === 'driver' ? t('onboarding.driver') : profile?.role === 'admin' ? t('admin.title') : t('onboarding.patron');
  return (
    <Screen title={t('profile.title')} back>
      {profile && (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Avatar uri={profile.avatar_url} name={profile.full_name} size={72} />
            <View style={{ flex: 1 }}>
              <Text weight="bold" style={{ fontSize: 18 }}>{profile.full_name}</Text>
              <Text>{ltr(profile.phone)}{profile.governorate ? ` · ${cityName(profile.governorate, lang)}` : ''}</Text>
              <Text style={{ color: colors.muted }}>{t('profile.role')} : {roleLabel}</Text>
            </View>
          </View>
          <Text style={{ color: colors.muted }}>
            {profile.rating_avg ? t('profile.rating', { avg: profile.rating_avg, n: profile.rating_count }) : t('profile.noRating')}
          </Text>
          <Button variant="secondary" title={t('profile.edit')} onPress={() => router.push('/profile-edit')} />
        </Card>
      )}
      <Card>
        <Text weight="semibold">{t('profile.language')}</Text>
        <LangSwitch />
      </Card>
      {profile?.role === 'driver' && <Button variant="ghost" title={t('vehicle.title')} onPress={() => router.push('/driver/vehicle')} />}
      {profile?.role === 'admin' && <Button variant="ghost" title={t('admin.title')} onPress={() => router.push('/admin')} />}
      <Button variant="danger" title={t('auth.logout')} onPress={async () => { await unregisterPush(); await api.signOut(); router.replace('/welcome'); }} />
    </Screen>
  );
}
