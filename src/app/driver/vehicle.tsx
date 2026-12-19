import React, { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, ErrorText, Field, Loading, Notice, Row, Screen, Text, errMsg } from '@/components/ui';
import { api } from '@/lib/api';
import type { Vehicle, VehicleType } from '@/lib/types';

const types: VehicleType[] = ['frigo', 'isotherme', 'pickup', 'plateau'];

export default function VehicleScreen() {
  const { t } = useTranslation();
  const [v, setV] = useState<Vehicle | null | undefined>(undefined);
  const [type, setType] = useState<VehicleType>('frigo');
  const [cap, setCap] = useState('');
  const [plate, setPlate] = useState('');
  const [docs, setDocs] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getMyVehicle().then((x) => {
      setV(x);
      if (x) { setType(x.type); setCap(String(x.capacity_kg)); setPlate(x.plate); setDocs(x.doc_note ?? ''); }
    }).catch((e) => { setV(null); setError(errMsg(e)); });
  }, []);

  const submit = async () => {
    const c = parseInt(cap, 10);
    if (!c || c <= 0 || !plate.trim() || !docs.trim()) { setError(t('common.required')); return; }
    setBusy(true); setError(null);
    try {
      await api.saveMyVehicle({ type, capacity_kg: c, plate: plate.trim(), doc_note: docs.trim() });
      router.replace('/driver');
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  if (v === undefined) return <Screen title={t('vehicle.title')} back><Loading /></Screen>;
  return (
    <Screen title={t('vehicle.title')} back>
      {v && <Notice text={v.validated ? t('vehicle.validated') : t('vehicle.notValidated')} tone={v.validated ? 'success' : 'warning'} />}
      <Card>
        <Text weight="semibold" style={{ fontSize: 14 }}>{t('vehicle.type')}</Text>
        <Row>{types.map((x) => <Chip key={x} label={t(`vehicleType.${x}`)} selected={type === x} onPress={() => setType(x)} />)}</Row>
        <Field label={t('vehicle.capacity')} value={cap} onChangeText={setCap} keyboardType="number-pad" inputMode="numeric" />
        <Field label={t('vehicle.plate')} value={plate} onChangeText={setPlate} autoCapitalize="characters" />
        <Field label={t('vehicle.docs')} hint={t('vehicle.docsHint')} value={docs} onChangeText={setDocs} />
      </Card>
      {v && <Text style={{ fontSize: 13 }}>{t('vehicle.resubmitNote')}</Text>}
      <ErrorText error={error} />
      <Button title={t('common.save')} onPress={submit} loading={busy} />
    </Screen>
  );
}
