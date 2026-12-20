import React, { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, useRtl } from './ui';
import { colors } from '@/lib/theme';
import { openNotification, useNotifications } from '@/lib/notifications';

// Bannière en haut de l'écran quand une notification arrive pendant que l'app est ouverte.
export function NotificationToast() {
  const { t } = useTranslation();
  const rtl = useRtl();
  const insets = useSafeAreaInsets();
  const { toast, dismissToast } = useNotifications();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(dismissToast, 8_000);
    return () => clearTimeout(timer);
  }, [toast?.id]);

  if (!toast) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ position: 'absolute', left: 12, right: 12, top: insets.top + 8, maxWidth: 696, alignSelf: 'center', direction: rtl ? 'rtl' : 'ltr' }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityHint={t('notif.open')}
        onPress={() => { dismissToast(); openNotification(toast); }}
        style={({ pressed }) => ({
          backgroundColor: colors.card, borderRadius: 14, padding: 12, gap: 2, opacity: pressed ? 0.9 : 1,
          borderStartWidth: 5, borderStartColor: colors.turquoise,
          shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6,
          flexDirection: 'row', alignItems: 'center',
        })}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight="bold">🔔 {toast.title}</Text>
          <Text style={{ color: colors.muted }} numberOfLines={2}>{toast.body}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} onPress={dismissToast} hitSlop={8}
          style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: colors.muted, fontSize: 18 }}>✕</Text>
        </Pressable>
      </Pressable>
    </View>
  );
}
