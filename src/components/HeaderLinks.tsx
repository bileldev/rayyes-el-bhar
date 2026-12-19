import React from 'react';
import { useTranslation } from 'react-i18next';
import { NavLink } from './ui';

export function ProfileLink() {
  const { t } = useTranslation();
  return <NavLink href="/profile" label={t('nav.profile')} />;
}
