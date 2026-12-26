import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ErrorText, Row, errMsg } from './ui';
import { pickPhoto, type PickedPhoto } from '@/lib/photos';

/** Deux boutons : prendre une photo, ou en choisir une dans la galerie. */
export function PhotoButtons({ onPick, square, disabled, variant = 'secondary' }: {
  onPick: (p: PickedPhoto) => void | Promise<void>; square?: boolean; disabled?: boolean; variant?: 'primary' | 'secondary' | 'ghost';
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<'camera' | 'library' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const go = async (from: 'camera' | 'library') => {
    setError(null);
    try {
      const p = await pickPhoto(from, { square });
      if (p) { setBusy(from); await onPick(p); }
    } catch (e) { setError(errMsg(e)); } finally { setBusy(null); }
  };
  return (
    <>
      <Row>
        <Button style={{ flex: 1, minWidth: 140 }} variant={variant} title={t('photo.take')} onPress={() => go('camera')} loading={busy === 'camera'} disabled={disabled || busy === 'library'} />
        <Button style={{ flex: 1, minWidth: 140 }} variant="ghost" title={t('photo.choose')} onPress={() => go('library')} loading={busy === 'library'} disabled={disabled || busy === 'camera'} />
      </Row>
      <ErrorText error={error} />
    </>
  );
}
