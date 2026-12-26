import React, { useEffect, useRef, useState } from 'react';
import { Image, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CardReader } from '@/components/CardReader';
import { NewAppNotice } from '@/components/NewAppNotice';
import { PhotoButtons } from '@/components/PhotoButtons';
import { Button, Card, Chip, ErrorText, Field, Loading, Notice, Row, Screen, Text, errMsg } from '@/components/ui';
import { api } from '@/lib/api';
import type { CardReaderHandle } from '@/lib/cardReader';
import { toDataUri, type PickedPhoto } from '@/lib/photos';
import { colors, radius } from '@/lib/theme';
import { MAX_VEHICLE_PHOTOS, categories, vehiclePhotos, type CardSide, type Vehicle, type VehicleType } from '@/lib/types';

export default function VehicleScreen() {
  const { t } = useTranslation();
  const [v, setV] = useState<Vehicle | null | undefined>(undefined);
  const [type, setType] = useState<VehicleType>('camionnette');
  const [model, setModel] = useState('');
  const [cap, setCap] = useState('');
  const [plate, setPlate] = useState('');
  const [taxId, setTaxId] = useState('');
  const [photos, setPhotos] = useState<{ uri: string; mime?: string }[]>([]); // mime présent = nouvelle photo à envoyer
  const [scan, setScan] = useState<Partial<Record<CardSide, 'done' | 'partial'>>>({});
  const [scanning, setScanning] = useState<CardSide | null>(null);
  const [preparing, setPreparing] = useState(false); // premier usage : le lecteur se télécharge
  const reader = useRef<CardReaderHandle>(null);
  const [fridge, setFridge] = useState(false); // lu au dos de la carte
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getMyVehicle().then((x) => {
      setV(x);
      if (!x) return;
      setType(x.type); setModel(x.model ?? ''); setCap(x.capacity_kg ? String(x.capacity_kg) : ''); setPlate(x.plate); setTaxId(x.tax_id ?? '');
      setPhotos(vehiclePhotos(x).map((uri) => ({ uri })));
    }).catch((e) => { setV(null); setError(errMsg(e)); });
  }, []);

  // La carte est lue dans le téléphone. Le service en ligne ne sert que si le téléphone ne peut pas (ancienne app).
  const scanPhoto = async (photo: string, side: CardSide) => {
    if (api.mode === 'demo' || !reader.current) return api.scanCarteGrise(photo, side);
    try {
      return await reader.current.read(photo, side);
    } catch (e) {
      if (errMsg(e) !== 'reader_unavailable') throw e;
      return api.scanCarteGrise(photo, side);
    }
  };

  // Remplit seulement ce qui a été lu : le reste garde sa valeur.
  const readCard = async (p: PickedPhoto, side: CardSide) => {
    setScan((all) => ({ ...all, [side]: undefined })); setScanning(side);
    try {
      const r = await scanPhoto(await toDataUri(p), side);
      // « Frigorifique » n'est écrit qu'au dos : la face avant ne l'efface pas.
      if (r.type && (side === 'back' || !fridge)) setType(r.type);
      if (side === 'back') setFridge(r.type === 'frigo');
      if (r.model) setModel(r.model);
      if (r.plate) setPlate(r.plate);
      if (r.capacity_kg) setCap(String(r.capacity_kg));
      if (r.tax_id) setTaxId(r.tax_id);
      const complete = side === 'front' ? r.type && r.model && r.plate : r.capacity_kg;
      setScan((all) => ({ ...all, [side]: complete ? 'done' : 'partial' }));
    } finally { setScanning(null); }
  };

  const submit = async () => {
    const c = parseInt(cap, 10);
    if (!photos.length || !plate.trim() || !taxId.trim()) { setError(t('vehicle.missing')); return; }
    setBusy(true); setError(null);
    try {
      const urls: string[] = [];
      for (const [i, p] of photos.entries()) {
        const url = p.mime ? await api.uploadPhoto(p.uri, p.mime) : p.uri;
        urls.push(url);
        // Déjà envoyée : un nouvel essai après une coupure ne la renvoie pas.
        if (p.mime) setPhotos((all) => all.map((x, j) => (j === i ? { uri: url } : x)));
      }
      await api.saveMyVehicle({
        type, model: model.trim() || null, capacity_kg: c > 0 ? c : null, plate: plate.trim(), tax_id: taxId.trim(), photos: urls, photo_url: urls[0],
      });
      router.replace('/home');
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  if (v === undefined) return <Screen title={t('vehicle.title')} back><Loading /></Screen>;
  return (
    <Screen title={t('vehicle.title')} back>
      {v && <Notice text={v.validated ? t('vehicle.validated') : t('vehicle.notValidated')} tone={v.validated ? 'success' : 'warning'} />}
      <Card>
        <Text weight="bold" style={{ fontSize: 17 }}>{t('scan.title')}</Text>
        <Text style={{ color: colors.muted }}>{t('scan.help')}</Text>
        <NewAppNotice />
        {(['front', 'back'] as const).map((side) => (
          <View key={side} style={{ gap: 8 }}>
            <Text weight="semibold">{t(`scan.${side}`)}</Text>
            <PhotoButtons onPick={(p) => readCard(p, side)} variant="primary" disabled={busy || (!!scanning && scanning !== side)} />
            {scanning === side && <Text accessibilityLiveRegion="polite">{t(preparing ? 'scan.preparing' : 'scan.reading')}</Text>}
            {scan[side] && <Notice tone={scan[side] === 'done' ? 'success' : 'warning'} text={t(scan[side] === 'done' ? 'scan.done' : 'scan.partial')} />}
          </View>
        ))}
        <CardReader ref={reader} onPreparing={setPreparing} />
      </Card>
      <Card>
        <Text weight="semibold" style={{ fontSize: 14 }}>{t('vehicle.type')}</Text>
        <Row>{(v && !categories.some((c) => c === v.type) ? [...categories, v.type] : categories).map((x) => <Chip key={x} label={t(`vehicleType.${x}`)} selected={type === x} onPress={() => setType(x)} />)}</Row>
        <Field label={t('vehicle.model')} value={model} onChangeText={setModel} maxLength={80} />
        <Field label={t('vehicle.capacity')} value={cap} onChangeText={setCap} keyboardType="number-pad" inputMode="numeric" />
        <Field label={t('vehicle.plate')} value={plate} onChangeText={setPlate} autoCapitalize="characters" style={{ writingDirection: 'ltr' }} />
        <Field label={t('vehicle.taxId')} value={taxId} onChangeText={setTaxId} autoCapitalize="characters" />
      </Card>
      <Card>
        <Text weight="semibold" style={{ fontSize: 14 }}>{t('vehicle.photos', { n: photos.length, max: MAX_VEHICLE_PHOTOS })}</Text>
        <Text style={{ color: colors.muted, fontSize: 13 }}>{t('vehicle.photosHelp')}</Text>
        <Row>
          {photos.map((p, i) => (
            <View key={p.uri.slice(-60) + i} style={{ width: 140, gap: 4 }}>
              <Image source={{ uri: p.uri }} style={{ width: 140, height: 105, borderRadius: radius, backgroundColor: colors.border }} accessibilityLabel={`${t('vehicle.photo')} ${i + 1}`} />
              <Button variant="ghost" title={t('photo.remove')} onPress={() => setPhotos((all) => all.filter((_, j) => j !== i))} disabled={busy} />
            </View>
          ))}
        </Row>
        {photos.length < MAX_VEHICLE_PHOTOS && <PhotoButtons onPick={(p) => setPhotos((all) => [...all, p])} disabled={busy} />}
      </Card>
      {v && <Text style={{ fontSize: 13 }}>{t('vehicle.resubmitNote')}</Text>}
      <ErrorText error={error} />
      <Button title={t('common.save')} onPress={submit} loading={busy} disabled={!!scanning} />
    </Screen>
  );
}
