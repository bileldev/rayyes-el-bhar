import React from 'react';
import { Row, Chip } from './ui';
import { useSession } from '@/lib/session';

export function LangSwitch() {
  const { lang, setLang } = useSession();
  return (
    <Row style={{ justifyContent: 'center' }}>
      <Chip label="العربية" selected={lang === 'ar'} onPress={() => setLang('ar')} />
      <Chip label="Français" selected={lang === 'fr'} onPress={() => setLang('fr')} />
    </Row>
  );
}
