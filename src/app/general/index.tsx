import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, ErrorText, Field, Route, Row, Screen, Text, callPhone, errMsg } from '@/components/ui';
import { Avatar } from '@/components/Avatar';
import { PhotoStrip } from '@/components/PhotoStrip';
import { CityArea } from '@/components/CityArea';
import { Stars } from '@/components/Stars';
import { api } from '@/lib/api';
import { placeName } from '@/lib/cities';
import { whatsappUrl } from '@/lib/contact';
import { formatDate, ltr, isDate, isTime, todayISO } from '@/lib/format';
import { useSession } from '@/lib/session';
import { colors } from '@/lib/theme';
import { categories, vehiclePhotos, type AvailabilityResult, type Category, type Lang } from '@/lib/types';

// Client : cherche un transporteur, puis l'appelle ou lui écrit sur WhatsApp.
export default function FindTransporter() {
  const { t } = useTranslation();
  const { profile } = useSession();
  const [category, setCategory] = useState<Category | null>(null);
  const [fromCity, setFromCity] = useState<string | null>(null);
  const [fromArea, setFromArea] = useState('');
  const [toCity, setToCity] = useState<string | null>(null);
  const [toArea, setToArea] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<AvailabilityResult[] | null>(null);

  if (!profile) return <Redirect href="/" />;

  const search = async () => {
    setError(null);
    if ((date && !isDate(date)) || (time && !isTime(time))) { setError(t('form.invalidDate')); return; }
    setBusy(true);
    try {
      setResults(await api.searchAvailabilities({
        category, from_city: fromCity, from_area: fromArea.trim() || null, to_city: toCity, to_area: toArea.trim() || null,
        day: date || null, time: time || null,
      }));
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <Screen title={t('section.general')} back>
      <Card>
        <Text weight="bold" style={{ fontSize: 16 }}>{t('general.category')}</Text>
        <Row>
          <Chip label={t('general.all')} selected={!category} onPress={() => setCategory(null)} />
          {categories.map((c) => <Chip key={c} label={t(`vehicleType.${c}`)} selected={category === c} onPress={() => setCategory(c)} />)}
        </Row>
      </Card>
      <Card>
        <CityArea label={t('form.from')} city={fromCity} area={fromArea} onCity={setFromCity} onArea={setFromArea} anyLabel={t('general.anywhere')} />
        <CityArea label={t('form.to')} city={toCity} area={toArea} onCity={setToCity} onArea={setToArea} anyLabel={t('general.anywhere')} />
        <Row>
          {['', todayISO(0), todayISO(1)].map((d, i) => (
            <Chip key={i} label={t(['driver.anyDate', 'general.today', 'general.tomorrow'][i])} selected={date === d} onPress={() => setDate(d)} />
          ))}
        </Row>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}><Field label={t('form.date')} value={date} onChangeText={setDate} /></View>
          <View style={{ flex: 1 }}><Field label={t('form.time')} value={time} onChangeText={setTime} /></View>
        </View>
        <Button title={t('driver.search')} onPress={search} loading={busy} />
        <ErrorText error={error} />
      </Card>
      {results && <Text weight="bold" style={{ fontSize: 18 }}>{t('general.results', { n: results.length })}</Text>}
      {results?.length === 0 && <Text style={{ color: colors.muted }}>{t('general.noResults')}</Text>}
      {results?.map((r) => <Result key={r.id} r={r} />)}
    </Screen>
  );
}

function Result({ r }: { r: AvailabilityResult }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language as Lang;
  const [contacted, setContacted] = useState(r.contacted);
  const [stars, setStars] = useState(r.my_stars ?? 0);
  const [error, setError] = useState<string | null>(null);

  const contact = (open: () => void) => {
    open();
    // Noté pour permettre un avis ; un souci réseau ne doit pas empêcher l'appel.
    api.contactTransporter(r.id).then(() => setContacted(true)).catch(() => {});
  };
  const review = async (n: number) => {
    const before = stars;
    setStars(n); setError(null);
    try { await api.reviewTransporter(r.driver_id, n); } catch (e) { setStars(before); setError(errMsg(e)); }
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <Avatar uri={r.avatar_url} name={r.full_name} size={64} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text weight="bold" style={{ fontSize: 17 }}>{r.full_name}</Text>
          <Text style={{ color: colors.muted }}>{t(`vehicleType.${r.category}`)}{r.model ? ` · ${ltr(r.model)}` : ''}</Text>
          <Text weight="semibold" style={{ color: r.rating_avg ? colors.warning : colors.muted }}>
            {r.rating_avg ? `★ ${r.rating_avg} (${r.rating_count})` : t('profile.noRating')}
          </Text>
        </View>
      </View>
      <PhotoStrip photos={vehiclePhotos(r)} height={150} />
      <Route from={placeName(r.from_city, r.from_area, lang)} to={placeName(r.to_city, r.to_area, lang)} bold />
      <Text style={{ color: colors.muted }}>{formatDate(r.day + 'T12:00:00')}{r.leave_at ? ` · ${r.leave_at.slice(0, 5)}` : ''}</Text>
      {r.notes && <Text>{r.notes}</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button style={{ flex: 1 }} title={t('request.call')} onPress={() => contact(() => callPhone(r.phone))} />
        <Button style={{ flex: 1 }} variant="secondary" title="WhatsApp" onPress={() => contact(() => Linking.openURL(whatsappUrl(r.whatsapp || r.phone)))} />
      </View>
      {contacted && (
        <View>
          <Text weight="semibold" style={{ fontSize: 14 }}>{t(stars ? 'general.yourReview' : 'general.leaveReview')}</Text>
          <Stars value={stars} onChange={review} />
        </View>
      )}
      <ErrorText error={error} />
    </Card>
  );
}
