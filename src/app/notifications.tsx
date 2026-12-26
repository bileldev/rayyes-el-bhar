import React, { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, ErrorText, Loading, Screen, Text } from '@/components/ui';
import { PushPrompt } from '@/components/PushPrompt';
import { UpdateStatus } from '@/components/UpdateStatus';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { openNotification, useNotifications } from '@/lib/notifications';
import { useLoad } from '@/lib/useAsync';
import { formatDateTime } from '@/lib/format';
import { colors } from '@/lib/theme';

export default function NotificationsScreen() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const { tick, refresh, unread } = useNotifications();
  const { data, error, loading, reload } = useLoad(() => api.listNotifications());

  // Une nouvelle notification arrive pendant qu'on regarde la liste.
  useEffect(() => { if (tick) reload(); }, [tick]);

  if (!profile) return <Redirect href="/" />;
  const markAll = async () => { await api.markNotificationsRead(); await Promise.all([reload(), refresh()]); };

  return (
    <Screen title={t('notif.title')} back>
      <UpdateStatus announced={!!data?.some((n) => n.kind === 'app_update' && Date.now() - Date.parse(n.created_at) < 7 * 86_400_000)} />
      <PushPrompt />
      {unread > 0 && <Button variant="ghost" title={t('notif.markAll')} onPress={markAll} />}
      <ErrorText error={error} />
      {loading && !data ? <Loading /> : data && data.length === 0 ? (
        <Text style={{ color: colors.muted, textAlign: 'center', marginTop: 20 }}>{t('notif.empty')}</Text>
      ) : data?.map((n) => (
        <Pressable key={n.id} accessibilityRole="button" onPress={() => { openNotification(n); refresh(); }}>
          {({ pressed }) => (
            <Card style={{ opacity: pressed ? 0.85 : 1, borderStartWidth: n.read_at ? 0 : 5, borderStartColor: colors.turquoise }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text weight={n.read_at ? 'semibold' : 'bold'} style={{ flex: 1 }}>{n.title}</Text>
                {!n.read_at && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.turquoise, marginTop: 8 }} />}
              </View>
              <Text style={{ color: n.read_at ? colors.muted : colors.text }}>{n.body}</Text>
              <Text style={{ color: colors.muted, fontSize: 12 }}>{formatDateTime(n.created_at)}</Text>
            </Card>
          )}
        </Pressable>
      ))}
    </Screen>
  );
}
