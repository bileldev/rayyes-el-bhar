import React, { useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, ErrorText, Field, Row, Screen, Text, errMsg } from '@/components/ui';
import { LangSwitch } from '@/components/LangSwitch';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { colors, radius } from '@/lib/theme';
import { cities, cityName } from '@/lib/cities';
import { validPhone } from '@/lib/contact';
import type { Role } from '@/lib/types';

export default function Onboarding() {
  const { t } = useTranslation();
  const { userId, profile, lang, refreshProfile } = useSession();
  const justSaved = useRef(false);
  const [role, setRole] = useState<Role | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [gov, setGov] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!userId) return <Redirect href="/welcome" />;
  // Un nouveau transporteur passe tout de suite à l'ajout de son véhicule.
  if (profile) return <Redirect href={justSaved.current && profile.role === 'driver' ? '/driver/vehicle' : '/'} />;

  const submit = async () => {
    if (!role || !name.trim() || !validPhone(phone) || (role === 'driver' && !validPhone(whatsapp))) { setError(t('common.required')); return; }
    setBusy(true); setError(null);
    try {
      await api.saveMyProfile({ role, full_name: name.trim(), phone: phone.trim(), whatsapp: whatsapp.trim() || null, lang, governorate: gov });
      await api.claimDevice();
      justSaved.current = true;
      await refreshProfile(); // le profil chargé déclenche la redirection ci-dessus
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  const RoleCard = ({ r, title, desc }: { r: Role; title: string; desc: string }) => (
    <Pressable accessibilityRole="radio" accessibilityState={{ checked: role === r }} onPress={() => setRole(r)} style={{ flex: 1, minWidth: 150 }}>
      <View style={{ borderWidth: 2, borderColor: role === r ? colors.navy : colors.border, backgroundColor: role === r ? colors.navy + '10' : '#fff', borderRadius: radius, padding: 14, gap: 4 }}>
        <Text weight="bold" style={{ fontSize: 17 }}>{title}</Text>
        <Text style={{ color: colors.muted }}>{desc}</Text>
      </View>
    </Pressable>
  );

  return (
    <Screen title={t('onboarding.title')}>
      <LangSwitch />
      <Card>
        <Text weight="bold" style={{ fontSize: 17 }}>{t('onboarding.whoAreYou')}</Text>
        <Row style={{ gap: 10 }}>
          <RoleCard r="patron" title={t('onboarding.patron')} desc={t('onboarding.patronDesc')} />
          <RoleCard r="driver" title={t('onboarding.driver')} desc={t('onboarding.driverDesc')} />
        </Row>
      </Card>
      <Card>
        <Field label={t('onboarding.fullName')} value={name} onChangeText={setName} autoComplete="name" />
        <Field label={t('onboarding.phone')} hint={t('onboarding.phoneHint')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" inputMode="tel" />
        <Field label={role === 'driver' ? 'WhatsApp' : t('onboarding.whatsappOptional')} hint={t('onboarding.phoneHint')} value={whatsapp} onChangeText={setWhatsapp} keyboardType="phone-pad" inputMode="tel" />
        <Text weight="semibold" style={{ fontSize: 14 }}>{t('onboarding.governorate')}</Text>
        <Row>{cities.map((g) => <Chip key={g} label={cityName(g, lang)} selected={gov === g} onPress={() => setGov(g)} />)}</Row>
      </Card>
      <ErrorText error={error} />
      <Button title={t('onboarding.continue')} onPress={submit} loading={busy} />
    </Screen>
  );
}
