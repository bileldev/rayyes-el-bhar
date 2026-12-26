import React, { useState } from 'react';
import { View } from 'react-native';
import { Redirect, router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Avatar } from '@/components/Avatar';
import { PhotoButtons } from '@/components/PhotoButtons';
import { Button, Card, Chip, ErrorText, Field, Row, Screen, Text, errMsg } from '@/components/ui';
import { api } from '@/lib/api';
import { cities, cityName } from '@/lib/cities';
import { validPhone } from '@/lib/contact';
import type { PickedPhoto } from '@/lib/photos';
import { useSession } from '@/lib/session';
import type { Profile } from '@/lib/types';

export default function ProfileEditScreen() {
  const { profile } = useSession();
  return profile ? <ProfileForm profile={profile} /> : <Redirect href="/" />;
}

function ProfileForm({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const { lang, refreshProfile } = useSession();
  const [avatar, setAvatar] = useState(profile.avatar_url ?? null);
  const [picked, setPicked] = useState<PickedPhoto | null>(null);
  const [name, setName] = useState(profile.full_name);
  const [phone, setPhone] = useState(profile.phone);
  const [whatsapp, setWhatsapp] = useState(profile.whatsapp ?? '');
  const [gov, setGov] = useState(profile.governorate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isDriver = profile.role === 'driver';

  const submit = async () => {
    if (!name.trim()) { setError(t('common.required')); return; }
    if (!validPhone(phone) || (isDriver || whatsapp.trim() ? !validPhone(whatsapp) : false)) { setError(t('profile.badPhone')); return; }
    setBusy(true); setError(null);
    try {
      const avatar_url = picked ? await api.uploadPhoto(picked.uri, picked.mime) : avatar;
      await api.saveMyProfile({
        role: profile.role, full_name: name.trim(), phone: phone.trim(), whatsapp: whatsapp.trim() || null, lang, governorate: gov, avatar_url,
      });
      await refreshProfile();
      if (router.canGoBack()) router.back(); else router.replace('/profile');
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  const shown = picked?.uri ?? avatar;
  return (
    <Screen title={t('profile.edit')} back>
      <Card>
        <View style={{ alignItems: 'center', paddingVertical: 4 }}><Avatar uri={shown} name={name} size={112} /></View>
        <PhotoButtons square onPick={setPicked} disabled={busy} />
        {shown && <Button variant="ghost" title={t('photo.remove')} onPress={() => { setPicked(null); setAvatar(null); }} disabled={busy} />}
      </Card>
      <Card>
        <Field label={t('onboarding.fullName')} value={name} onChangeText={setName} autoComplete="name" />
        <Field label={t('onboarding.phone')} hint={t('onboarding.phoneHint')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" inputMode="tel" />
        <Field label={isDriver ? 'WhatsApp' : t('onboarding.whatsappOptional')} hint={t('onboarding.phoneHint')} value={whatsapp} onChangeText={setWhatsapp} keyboardType="phone-pad" inputMode="tel" />
        <Text weight="semibold" style={{ fontSize: 14 }}>{t('onboarding.governorate')}</Text>
        <Row>{cities.map((g) => <Chip key={g} label={cityName(g, lang)} selected={gov === g} onPress={() => setGov(g)} />)}</Row>
      </Card>
      <ErrorText error={error} />
      <Button title={t('common.save')} onPress={submit} loading={busy} />
    </Screen>
  );
}
