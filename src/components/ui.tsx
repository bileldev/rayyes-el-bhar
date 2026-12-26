import React from 'react';
import {
  ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text as RNText, TextInput,
  TextProps, View, ViewStyle, StyleProp, TextInputProps, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Link, router } from 'expo-router';
import { KeyboardScroll, KeyboardSpace } from './KeyboardScroll';
import { colors, fonts, radius } from '@/lib/theme';
import { api } from '@/lib/api';
import type { RequestStatus } from '@/lib/types';

export function useRtl() {
  const { i18n } = useTranslation();
  return i18n.language === 'ar';
}

export function Text({ style, weight = 'regular', ...rest }: TextProps & { weight?: keyof typeof fonts }) {
  const rtl = useRtl();
  return (
    <RNText
      {...rest}
      style={[{ fontFamily: fonts[weight], color: colors.text, fontSize: 15, textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' }, style]}
    />
  );
}

export function Screen({
  children, scroll = true, title, back, right,
}: { children: React.ReactNode; scroll?: boolean; title?: string; back?: boolean; right?: React.ReactNode }) {
  const rtl = useRtl();
  const { t } = useTranslation();
  const body = (
    <View style={styles.body}>
      {api.mode === 'demo' && (
        <View style={styles.demo}><Text style={styles.demoText}>{t('common.demoBanner')}</Text></View>
      )}
      {children}
    </View>
  );
  return (
    <KeyboardSpace>
      <SafeAreaView style={[styles.safe, { direction: rtl ? 'rtl' : 'ltr' }]} edges={['top', 'left', 'right']}>
        <View style={styles.header}>
          <View style={styles.headerSide}>
            {back ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('common.back')} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12} style={styles.backBtn}>
                <RNText style={styles.backArrow}>{rtl ? '→' : '←'}</RNText>
              </Pressable>
            ) : (
              <Image source={require('../../assets/brand/rayyes-ettrik.png')} style={styles.headerLogo} accessibilityLabel={t('app.name')} />
            )}
          </View>
          <Text weight="bold" style={styles.headerTitle} numberOfLines={1}>{title ?? t('app.name')}</Text>
          <View style={[styles.headerSide, { alignItems: 'flex-end' }]}>{right}</View>
        </View>
        {scroll ? (
          <KeyboardScroll contentContainerStyle={styles.scroll}>{body}</KeyboardScroll>
        ) : body}
      </SafeAreaView>
    </KeyboardSpace>
  );
}

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({
  title, onPress, variant = 'primary', disabled, loading, style,
}: { title: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle> }) {
  const bg = { primary: colors.navy, secondary: colors.turquoise, danger: colors.danger, ghost: 'transparent' }[variant];
  const fg = variant === 'ghost' ? colors.navy : variant === 'secondary' ? colors.navyDark : '#fff';
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        variant === 'ghost' && { borderWidth: 1, borderColor: colors.border }, style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : <Text weight="bold" style={{ color: fg, textAlign: 'center', fontSize: 16 }}>{title}</Text>}
    </Pressable>
  );
}

export function Field({ label, hint, error, style, ...rest }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  const rtl = useRtl();
  return (
    <View style={{ marginBottom: 14 }}>
      <Text weight="semibold" style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.muted}
        placeholder={hint}
        {...rest}
        style={[styles.input, { textAlign: rtl ? 'right' : 'left', writingDirection: rtl ? 'rtl' : 'ltr' }, error ? { borderColor: colors.danger } : null, style]}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

export function Chip({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && { backgroundColor: colors.navy, borderColor: colors.navy }]}
    >
      <Text weight="semibold" style={{ color: selected ? '#fff' : colors.navy, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, style]}>{children}</View>;
}

const statusColor: Record<RequestStatus, string> = {
  pending_payment: colors.warning, open: colors.navyLight, accepted: colors.success,
  en_route: colors.success, delivered: colors.muted, cancelled: colors.danger,
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.badge, { backgroundColor: statusColor[status] + '22' }]}>
      <Text weight="semibold" style={{ color: statusColor[status], fontSize: 13 }}>{t(`status.${status}`)}</Text>
    </View>
  );
}

export function Notice({ text, tone = 'info', children }: { text: string; tone?: 'info' | 'warning' | 'success' | 'danger'; children?: React.ReactNode }) {
  const c = { info: colors.navyLight, warning: colors.warning, success: colors.success, danger: colors.danger }[tone];
  return (
    <View style={[styles.notice, { borderColor: c, backgroundColor: c + '14' }]}>
      <Text style={{ color: colors.text }}>{text}</Text>
      {children}
    </View>
  );
}

export function Loading() {
  return <View style={{ padding: 40 }}><ActivityIndicator color={colors.navy} size="large" /></View>;
}

export function ErrorText({ error }: { error: string | null }) {
  const { t } = useTranslation();
  if (!error) return null;
  const key = `errors.${error}`;
  const msg = t(key, { defaultValue: '' }) || error;
  return <Text style={styles.error} accessibilityLiveRegion="polite">{msg}</Text>;
}

export function NavLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href as any} asChild>
      <Pressable accessibilityRole="link" hitSlop={8} style={styles.navLink}>
        <Text weight="semibold" style={{ color: '#fff', fontSize: 14 }}>{label}</Text>
      </Pressable>
    </Link>
  );
}

export function callPhone(phone: string) {
  Linking.openURL(`tel:${phone.replace(/\s/g, '')}`);
}

export function errMsg(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.navy },
  header: {
    flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, backgroundColor: colors.navy, gap: 12,
  },
  headerSide: { minWidth: 44, flexShrink: 0 },
  headerLogo: { width: 40, height: 40, borderRadius: 10 },
  headerTitle: { flex: 1, color: '#fff', fontSize: 18, textAlign: 'center' },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  backArrow: { color: '#fff', fontSize: 26 },
  scroll: { flexGrow: 1, backgroundColor: colors.bg },
  body: { flex: 1, backgroundColor: colors.bg, padding: 16, gap: 14, width: '100%', maxWidth: 720, alignSelf: 'center' },
  demo: { backgroundColor: colors.sun + '33', borderRadius: 10, padding: 8 },
  demoText: { fontSize: 13, color: colors.navyDark, textAlign: 'center' },
  card: {
    backgroundColor: colors.card, borderRadius: radius, padding: 16, borderWidth: 1, borderColor: colors.border, gap: 8,
    ...Platform.select({ web: { boxShadow: '0 1px 3px rgba(10,47,79,0.08)' } as any, default: { elevation: 1 } }),
  },
  btn: { minHeight: 50, borderRadius: radius, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  label: { marginBottom: 6, fontSize: 14, color: colors.navyDark },
  input: {
    minHeight: 50, borderWidth: 1, borderColor: colors.border, borderRadius: radius, paddingHorizontal: 14, fontSize: 16,
    backgroundColor: '#fff', color: colors.text, fontFamily: fonts.regular,
  },
  error: { color: colors.danger, marginTop: 4, fontSize: 14 },
  chip: { minHeight: 40, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999 },
  notice: { borderWidth: 1, borderRadius: radius, padding: 12, gap: 10 },
  navLink: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 6 },
});

// Départ → arrivée, dans le bon sens en arabe comme en français.
export function Route({ from, to, bold }: { from: string; to: string; bold?: boolean }) {
  const rtl = useRtl();
  const w = bold ? 'semibold' : 'regular';
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
      <Text weight={w}>{from}</Text>
      <Text weight="bold" style={{ color: colors.turquoise, fontSize: 20, lineHeight: 22 }}>{rtl ? '←' : '→'}</Text>
      <Text weight={w}>{to}</Text>
    </View>
  );
}
