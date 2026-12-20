import React from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { NavLink, Text } from './ui';
import { useNotifications } from '@/lib/notifications';
import { colors } from '@/lib/theme';

export function NotificationBell() {
  const { t } = useTranslation();
  const { unread } = useNotifications();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={unread ? t('notif.bellUnread', { n: unread }) : t('notif.title')}
      onPress={() => router.push('/notifications')}
      hitSlop={8}
      style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ fontSize: 22, color: '#fff' }}>🔔</Text>
      {unread > 0 && (
        <View style={{
          position: 'absolute', top: 4, right: 2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4,
          backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: colors.navy,
        }}>
          <Text weight="bold" style={{ color: '#fff', fontSize: 11, lineHeight: 14 }}>{unread > 99 ? '99+' : unread}</Text>
        </View>
      )}
    </Pressable>
  );
}

export function ProfileLink() {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
      <NotificationBell />
      <NavLink href="/profile" label={t('nav.profile')} />
    </View>
  );
}
