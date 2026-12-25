import React, { useEffect, useState } from 'react';
import { Image } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, ErrorText, Field, Loading, Notice, Row, Screen, Text, errMsg } from '@/components/ui';
import { api } from '@/lib/api';
import { colors, radius } from '@/lib/theme';
import { categories, type Vehicle, type VehicleType } from '@/lib/types';

export default function VehicleScreen() {
  const { t } = useTranslation();
  const [v, setV] = useState<Vehicle | null | undefined>(undefined);
  const [type, setType] = useState<VehicleType>('camionnette');
  const [cap, setCap] = useState('');
  const [plate, setPlate] = useState('');
  const [taxId, setTaxId] = useState('');
  const [photo, setPhoto] = useState<{ uri: string; mime?: string } | null>(null); // mime présent = nouvelle photo à envoyer
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getMyVehicle().then((x) => {
      setV(x);
      if (x) { setType(x.type); setCap(x.capacity_kg ? String(x.capacity_kg) : ''); setPlate(x.plate); setTaxId(x.tax_id ?? ''); if (x.photo_url) setPhoto({ uri: x.photo_url }); }
    }).catch((e) => { setV(null); setError(errMsg(e)); });
  }, []);

  const pickPhoto = async () => {
    setError(null);
    try {
      const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.5 });
      const a = res.canceled ? null : res.assets[0];
      if (a) setPhoto({ uri: a.uri, mime: a.mimeType ?? 'image/jpeg' });
    } catch (e) { setError(errMsg(e)); }
  };

  const submit = async () => {
    const c = parseInt(cap, 10);
    if (!photo || !plate.trim() || !taxId.trim()) { setError(t('common.required')); return; }
    setBusy(true); setError(null);
    try {
      const photo_url = photo.mime ? await api.uploadVehiclePhoto(photo.uri, photo.mime) : photo.uri;
      await api.saveMyVehicle({ type, capacity_kg: c > 0 ? c : null, plate: plate.trim(), tax_id: taxId.trim(), photo_url });
      router.replace('/home');
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  if (v === undefined) return <Screen title={t('vehicle.title')} back><Loading /></Screen>;
  return (
    <Screen title={t('vehicle.title')} back>
      {v && <Notice text={v.validated ? t('vehicle.validated') : t('vehicle.notValidated')} tone={v.validated ? 'success' : 'warning'} />}
      <Card>
        <Text weight="semibold" style={{ fontSize: 14 }}>{t('vehicle.type')}</Text>
        <Row>{(v && !categories.some((c) => c === v.type) ? [...categories, v.type] : categories).map((x) => <Chip key={x} label={t(`vehicleType.${x}`)} selected={type === x} onPress={() => setType(x)} />)}</Row>
        <Field label={t('vehicle.capacity')} value={cap} onChangeText={setCap} keyboardType="number-pad" inputMode="numeric" />
        <Field label={t('vehicle.plate')} value={plate} onChangeText={setPlate} autoCapitalize="characters" />
        <Field label={t('vehicle.taxId')} value={taxId} onChangeText={setTaxId} autoCapitalize="characters" />
        <Text weight="semibold" style={{ fontSize: 14 }}>{t('vehicle.photo')}</Text>
        {photo && <Image source={{ uri: photo.uri }} style={{ width: '100%', height: 190, borderRadius: radius, backgroundColor: colors.border }} accessibilityLabel={t('vehicle.photo')} />}
        <Button variant="secondary" title={t(photo ? 'vehicle.changePhoto' : 'vehicle.addPhoto')} onPress={pickPhoto} />
      </Card>
      {v && <Text style={{ fontSize: 13 }}>{t('vehicle.resubmitNote')}</Text>}
      <ErrorText error={error} />
      <Button title={t('common.save')} onPress={submit} loading={busy} />
    </Screen>
  );
}
