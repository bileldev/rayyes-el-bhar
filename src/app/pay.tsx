import React, { useEffect, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Button, Card, Chip, ErrorText, Field, Notice, Row, Screen, Text, errMsg } from '@/components/ui';
import { api } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { colors } from '@/lib/theme';
import type { Payment, PaymentMethod, Settings } from '@/lib/types';

export default function Pay() {
  const { kind, request, availability } = useLocalSearchParams<{ kind: Payment['kind']; request?: string; availability?: string }>();
  const { t } = useTranslation();
  const [settings, setSettings] = useState<Settings | null>(null);
  const [history, setHistory] = useState<Payment[]>([]);
  const [method, setMethod] = useState<PaymentMethod>('d17');
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    api.getSettings().then(setSettings).catch(() => {});
    api.listMyPayments().then(setHistory).catch(() => {});
  }, [sent]);

  const amount = settings && (kind === 'subscription' ? settings.price_subscription : kind === 'availability' ? settings.price_availability : settings.price_request);
  const number = method === 'd17' ? settings?.d17_number : method === 'flouci' ? settings?.flouci_number : '';

  const submit = async () => {
    if (!ref.trim()) { setError(t('common.required')); return; }
    setBusy(true); setError(null);
    try {
      await api.createPayment({ kind, request_id: request ?? null, ...(availability ? { availability_id: availability } : {}), method, reference: ref.trim() });
      setSent(true);
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  };

  return (
    <Screen title={t('pay.title')} back>
      <Card>
        <Text weight="bold" style={{ fontSize: 17 }}>{t(kind === 'subscription' ? 'pay.subscription' : kind === 'availability' ? 'pay.availabilityFee' : 'pay.requestFee')}</Text>
        <Text weight="bold" style={{ fontSize: 26, color: colors.navy }}>{amount == null ? '…' : t('pay.amount', { n: amount })}</Text>
      </Card>
      {sent ? (
        <>
          <Notice text={t('pay.sent')} tone="success" />
          <Button title={t('nav.home')} onPress={() => router.replace('/')} />
        </>
      ) : (
        <Card>
          <Text weight="semibold" style={{ fontSize: 14 }}>{t('pay.method')}</Text>
          <Row>{(['d17', 'flouci', 'cash'] as PaymentMethod[]).map((m) => <Chip key={m} label={t(`pay.${m}`)} selected={method === m} onPress={() => setMethod(m)} />)}</Row>
          {method !== 'cash' && <Notice text={number ? t('pay.sendTo', { num: number }) : t('pay.numberSoon')} />}
          <Field label={t('pay.reference')} hint={t('pay.referenceHint')} value={ref} onChangeText={setRef} />
          <ErrorText error={error} />
          <Button title={t('pay.submit')} onPress={submit} loading={busy} />
        </Card>
      )}
      {history.length > 0 && (
        <Card>
          <Text weight="semibold">{t('pay.history')}</Text>
          {history.slice(0, 10).map((p) => (
            <Text key={p.id} style={{ fontSize: 14 }}>
              {formatDateTime(p.created_at)} · {t('common.dt', { n: p.amount })} · {t(`pay.${p.status}`)}
            </Text>
          ))}
        </Card>
      )}
    </Screen>
  );
}
