import React from 'react';
import { Linking } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Button, Notice } from './ui';
import { SITE_URL } from '@/lib/site';
import { useSession } from '@/lib/session';
import { needsNewApp } from '@/lib/webview';

/** Seuls les transporteurs lisent des cartes grises. */
export const useNeedsNewApp = () => useSession().profile?.role === 'driver' && needsNewApp;

/** Anciennes apps Android : propose le nouveau fichier. Rien sur le site ni dans l'app récente. */
export function NewAppNotice() {
  const { t } = useTranslation();
  if (!useNeedsNewApp()) return null;
  return (
    <Notice text={t('update.newApp')}>
      <Button title={t('update.newAppGet')} onPress={() => Linking.openURL(`${SITE_URL}/download/`)} />
    </Notice>
  );
}
