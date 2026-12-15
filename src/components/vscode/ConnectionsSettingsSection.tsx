import React from 'react';
import { Plug } from 'lucide-react';
import type { ResolvedLocale } from '@shared/types';
import { GoogleCalendarSettingsSection } from './GoogleCalendarSettingsSection';
import { GoogleDriveSettingsSection } from './GoogleDriveSettingsSection';

interface ConnectionsSettingsSectionProps {
  locale: ResolvedLocale;
}

export const ConnectionsSettingsSection: React.FC<
  ConnectionsSettingsSectionProps
> = ({ locale }) => {
  const isEn = locale === 'en';

  return (
    <div className="space-y-6">
      <div className="border-b border-[var(--vsc-border)] pb-3">
        <div className="flex items-center gap-2">
          <Plug size={18} className="text-[var(--accent)]" />
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            Connections
          </h2>
        </div>
        <p className="text-xs text-[var(--text-muted)] mt-1">
          {isEn
            ? 'Connect external calendars, apps, and services to your Kalemlique workspace.'
            : 'Harici takvimleri, uygulamaları ve servisleri Kalemlique çalışma alanınıza bağlayın.'}
        </p>
      </div>

      <div className="space-y-4">
        <GoogleCalendarSettingsSection locale={locale} embedded />
        <GoogleDriveSettingsSection locale={locale} />
      </div>
    </div>
  );
};
