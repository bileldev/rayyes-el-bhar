import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Notice } from './ui';
import { NewAppNotice, useNeedsNewApp } from './NewAppNotice';
import { applyUpdate, checkForUpdate, useUpdateState } from '@/lib/updates';

/**
 * Où en est la mise à jour, en haut des notifications : c'est l'écran qui s'ouvre quand on touche
 * « Nouvelle version disponible ». Le bouton apparaît seul dès que la version est téléchargée.
 * announced : l'admin a annoncé une version cette semaine ; sinon on ne montre que le bouton.
 */
export function UpdateStatus({ announced }: { announced: boolean }) {
  const { t } = useTranslation();
  const state = useUpdateState();
  const needsNewApp = useNeedsNewApp();
  useEffect(() => { checkForUpdate(); }, []);
  if (state === 'ready') {
    return (
      <Notice text={t('update.ready')}>
        <Button title={t('update.apply')} onPress={applyUpdate} />
      </Notice>
    );
  }
  if (needsNewApp) return <NewAppNotice />;
  if (!announced || state === 'idle') return null;
  if (state === 'checking') return <Notice text={t('update.downloading')} />;
  if (state === 'latest') return <Notice tone="success" text={t('update.latest')} />;
  return (
    <Notice tone="warning" text={t('update.failed')}>
      <Button variant="ghost" title={t('update.retry')} onPress={() => checkForUpdate()} />
    </Notice>
  );
}
