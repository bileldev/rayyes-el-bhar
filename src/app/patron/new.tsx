import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, ErrorText, Field, Notice, Row, Screen, Text, errMsg } from '@/components/ui';
import { PlaceInput } from '@/components/PlaceInput';
import { api } from '@/lib/api';
import { todayISO } from '@/lib/format';
import { isFreePeriod } from '@/lib/access';
import { useLoad } from '@/lib/useAsync';
import { colors } from '@/lib/theme';
import type { CargoType } from '@/lib/types';

const cargoTypes: CargoType[] = ['fresh_fish', 'boxes', 'nets', 'engine', 'ice', 'other'];

export default function NewRequest() {
  const { t } = useTranslation();
  const [cargo, setCargo] = useState<CargoType>('fresh_fish');
  const [weight, setWeight] = useState('');
  const [cold, setCold] = useState(true);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [date, setDate] = useState(todayISO(1));
  const [time, setTime] = useState('05:00');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { data: settings } = useLoad(() => api.getSettings());
  const [tried, setTried] = useState(false);

  const submit = async () => {
    setTried(true); setError(null);
    if (!from.trim() || !to.trim()) { setError(t('common.required')); return; }
    const when = new Date(`${date}T${time}:00`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time) || isNaN(when.getTime())) { setError(t('form.invalidDate')); return; }
    setBusy(true);
    try {
      const r = await api.createRequest({
        cargo_type: cargo,
        weight_kg: weight ? Math.max(1, parseInt(weight, 10)) || null : null,
        needs_cold: cold,
        from_label: from.trim(),
        to_label: to.trim(),
        pickup_at: when.toISOString(),
        proposed_price: price ? Number(price.replace(',', '.')) || null : null,
        notes: notes.trim() || null,
      });
      if (r.status === 'pending_payment') router.replace({ pathname: '/pay', params: { kind: 'request', request: r.id } });
      else router.replace('/patron');
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <Screen title={t('patron.new')} back>
      <Card>
        <Text weight="semibold" style={{ fontSize: 14 }}>{t('form.cargo')}</Text>
        <Row>{cargoTypes.map((c) => <Chip key={c} label={t(`cargo.${c}`)} selected={cargo === c} onPress={() => { setCargo(c); if (c === 'fresh_fish') setCold(true); }} />)}</Row>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 }}>
          <Text weight="semibold">{t('form.cold')}</Text>
          <Switch value={cold} onValueChange={setCold} trackColor={{ true: colors.turquoise }} accessibilityLabel={t('form.cold')} />
        </View>
        <Field label={t('form.weight')} value={weight} onChangeText={setWeight} keyboardType="number-pad" inputMode="numeric" />
      </Card>
      <Card>
        <PlaceInput label={t('form.from')} value={from} onChange={setFrom} error={tried && !from.trim() ? t('common.required') : null} />
        <PlaceInput label={t('form.to')} value={to} onChange={setTo} error={tried && !to.trim() ? t('common.required') : null} />
        <Row style={{ flexWrap: 'nowrap' }}>
          <View style={{ flex: 1 }}><Field label={t('form.date')} value={date} onChangeText={setDate} /></View>
          <View style={{ flex: 1 }}><Field label={t('form.time')} value={time} onChangeText={setTime} /></View>
        </Row>
      </Card>
      <Card>
        <Field label={t('form.price')} value={price} onChangeText={setPrice} keyboardType="decimal-pad" inputMode="decimal" />
        <Field label={t('form.notes')} value={notes} onChangeText={setNotes} multiline style={{ minHeight: 80, paddingTop: 12 }} />
      </Card>
      {settings && (isFreePeriod(settings)
        ? <Notice tone="success" text={t('form.freeNote')} />
        : <Notice text={t('form.feeNote', { n: settings.price_request })} />)}
      <ErrorText error={error} />
      <Button title={t('form.submit')} onPress={submit} loading={busy} />
    </Screen>
  );
}
