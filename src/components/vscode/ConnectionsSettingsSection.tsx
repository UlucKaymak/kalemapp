import React from 'react';
import type { ResolvedLocale } from '@shared/types';
import { GoogleCalendarSettingsSection } from './GoogleCalendarSettingsSection';
import { GoogleDriveSettingsSection } from './GoogleDriveSettingsSection';

interface ConnectionsSettingsSectionProps {
  locale: ResolvedLocale;
}

export const ConnectionsSettingsSection: React.FC<
  ConnectionsSettingsSectionProps
> = ({ locale }) => {
  return (
    <div className="space-y-8">
      <GoogleCalendarSettingsSection locale={locale} embedded />
      <GoogleDriveSettingsSection locale={locale} />
    </div>
  );
};
