import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ErrorText, Notice } from './ui';
import { registerForPush } from '@/lib/push';
import { askWebPush, webPushState } from '@/lib/webPush';

/** Propose les notifications du téléphone sur le site. Rien ne s'affiche dans l'app Android ni une fois activé. */
export function PushPrompt({ onlyAsk = false }: { onlyAsk?: boolean }) {
  const { t } = useTranslation();
  const [state, setState] = useState(webPushState);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (state === 'none' || (state === 'on' && !error) || (onlyAsk && state === 'denied')) return null;
  if (state === 'install' || state === 'denied') return <Notice text={t(`push.${state}`)} />;

  const enable = async () => {
    setBusy(true);
    setError(null);
    try {
      await askWebPush();
      const now = webPushState();
      if (now === 'on' && (await registerForPush()) !== 'ok') setError('push_failed');
      setState(now);
    } catch {
      setError('push_failed');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Notice text={t('push.why')}>
      <Button title={t('push.enable')} onPress={enable} loading={busy} />
      <ErrorText error={error} />
    </Notice>
  );
}
