import React, { useState } from 'react';
import { Platform, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, ErrorText, Field, Notice, Screen, Text, errMsg } from '@/components/ui';
import { SectionCard } from '@/components/SectionCard';
import { LangSwitch } from '@/components/LangSwitch';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';

export default function Welcome() {
  const { t } = useTranslation();
  const { userId, kicked, clearKicked } = useSession();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (userId) return <Redirect href="/" />;

  const submit = async () => {
    setError(null); setInfo(null); clearKicked();
    if (!email.trim() || !password) { setError(t('common.required')); return; }
    setBusy(true);
    try {
      if (mode === 'signup') {
        const { needsConfirmation } = await api.signUp(email.trim(), password);
        if (needsConfirmation) { setInfo(t('auth.checkEmail')); setMode('login'); return; }
      } else {
        await api.signIn(email.trim(), password);
      }
      // La session ouverte déclenche la redirection ci-dessus. Une seconde redirection ici
      // ramenait à l'accueil quelqu'un qui avait déjà ouvert une partie de l'app.
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: 10, paddingTop: 8 }}>
        <Text weight="bold" style={{ fontSize: 32, lineHeight: 52, textAlign: 'center', color: colors.navy }}>{t('app.name')}</Text>
        <Text style={{ textAlign: 'center', color: colors.muted, fontSize: 16 }}>{t('app.tagline')}</Text>
        <LangSwitch />
      </View>
      <SectionCard section="general" desc={t('section.generalClient')} />
      <SectionCard section="fishing" desc={t('section.fishingClient')} />
      {Platform.OS === 'web' && (
        <Button variant="secondary" title={t('app.downloadAndroid')} onPress={() => { window.location.href = '/download/'; }} />
      )}
      <Card>
        <Text weight="bold" style={{ fontSize: 20 }}>{mode === 'login' ? t('auth.login') : t('auth.signup')}</Text>
        {kicked && <Notice text={t('auth.otherDevice')} tone="warning" />}
        {info && <Notice text={info} tone="success" />}
        <Field label={t('auth.email')} value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" inputMode="email" />
        <Field label={t('auth.password')} value={password} onChangeText={setPassword} secureTextEntry autoComplete={mode === 'login' ? 'current-password' : 'new-password'} onSubmitEditing={submit} />
        <ErrorText error={error} />
        <Button title={mode === 'login' ? t('auth.login') : t('auth.signup')} onPress={submit} loading={busy} />
        <Button variant="ghost" title={mode === 'login' ? t('auth.noAccount') : t('auth.haveAccount')} onPress={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(null); }} />
        {api.mode === 'demo' && <Text style={{ color: colors.muted, fontSize: 13, textAlign: 'center' }}>{t('auth.demoHint')}</Text>}
      </Card>
    </Screen>
  );
}
