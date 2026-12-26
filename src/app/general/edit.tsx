import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, ErrorText, Field, Loading, Row, Screen, Text, errMsg } from '@/components/ui';
import { CityArea } from '@/components/CityArea';
import { api } from '@/lib/api';
import { validPhone } from '@/lib/contact';
import { isDate, isTime, todayISO } from '@/lib/format';
import { useSession } from '@/lib/session';
import { categories, type Category, type VehicleType } from '@/lib/types';

const guess = (v?: VehicleType): Category =>
  categories.find((c) => c === v) ?? (v === 'isotherme' ? 'frigo' : v === 'plateau' ? 'poids_lourd' : 'camionnette');

// Transporteur : publie ou met à jour une disponibilité.
export default function EditAvailability() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { t } = useTranslation();
  const { profile, refreshProfile } = useSession();
  const [ready, setReady] = useState(false);
  const [category, setCategory] = useState<Category>('camionnette');
  const [fromCity, setFromCity] = useState<string | null>(null);
  const [fromArea, setFromArea] = useState('');
  const [toCity, setToCity] = useState<string | null>(null);
  const [toArea, setToArea] = useState('');
  const [date, setDate] = useState(todayISO(1));
  const [time, setTime] = useState('');
  const [notes, setNotes] = useState('');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [whatsapp, setWhatsapp] = useState(profile?.whatsapp ?? profile?.phone ?? '');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const [vehicle, mine] = await Promise.all([api.getMyVehicle(), id ? api.listMyAvailabilities() : []]);
      const a = mine.find((x) => x.id === id);
      if (a) {
        setCategory(a.category); setFromCity(a.from_city); setFromArea(a.from_area ?? ''); setToCity(a.to_city); setToArea(a.to_area ?? '');
        setDate(a.day); setTime(a.leave_at?.slice(0, 5) ?? ''); setNotes(a.notes ?? '');
      } else setCategory(guess(vehicle?.type));
    })().catch((e) => setError(errMsg(e))).finally(() => setReady(true));
  }, [id]);

  if (profile?.role !== 'driver') return <Redirect href="/" />;

  const submit = async () => {
    setTried(true); setError(null);
    if (!fromCity || !toCity || !validPhone(phone) || !validPhone(whatsapp)) { setError(t('common.required')); return; }
    if (!isDate(date) || (time && !isTime(time))) { setError(t('form.invalidDate')); return; }
    setBusy(true);
    try {
      if (phone.trim() !== profile.phone || whatsapp.trim() !== profile.whatsapp) {
        const { role, full_name, lang, governorate } = profile;
        await api.saveMyProfile({ role, full_name, lang, governorate, phone: phone.trim(), whatsapp: whatsapp.trim() });
        await refreshProfile();
      }
      const a = await api.saveAvailability({
        category, from_city: fromCity, from_area: fromArea.trim() || null, to_city: toCity, to_area: toArea.trim() || null,
        day: date, leave_at: time || null, notes: notes.trim() || null,
      }, id);
      if (!id && a.status === 'pending_payment') router.replace({ pathname: '/pay', params: { kind: 'availability', availability: a.id } });
      else if (router.canGoBack()) router.back();
      else router.replace('/general/mine');
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  const title = t(id ? 'general.update' : 'general.publish');
  if (!ready) return <Screen title={title} back><Loading /></Screen>;
  return (
    <Screen title={title} back>
      <Card>
        <Text weight="bold" style={{ fontSize: 16 }}>{t('general.category')}</Text>
        <Row>{categories.map((c) => <Chip key={c} label={t(`vehicleType.${c}`)} selected={category === c} onPress={() => setCategory(c)} />)}</Row>
      </Card>
      <Card>
        <CityArea label={t('form.from')} city={fromCity} area={fromArea} onCity={setFromCity} onArea={setFromArea} error={tried && !fromCity} />
        <CityArea label={t('form.to')} city={toCity} area={toArea} onCity={setToCity} onArea={setToArea} error={tried && !toCity} />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Field label={t('form.date')} value={date} onChangeText={setDate} /></View>
          <View style={{ flex: 1 }}><Field label={t('general.timeOptional')} value={time} onChangeText={setTime} /></View>
        </View>
        <Field label={t('form.notes')} value={notes} onChangeText={setNotes} multiline style={{ minHeight: 80, paddingTop: 12 }} />
      </Card>
      <Card>
        <Field label={t('onboarding.phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" inputMode="tel" />
        <Field label="WhatsApp" value={whatsapp} onChangeText={setWhatsapp} keyboardType="phone-pad" inputMode="tel" />
      </Card>
      <ErrorText error={error} />
      <Button title={t('common.save')} onPress={submit} loading={busy} />
    </Screen>
  );
}
