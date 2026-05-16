'use client';
import { useState } from 'react';
import BusinessInfoTab from './tabs/BusinessInfoTab';
import BusinessHoursTab from './tabs/BusinessHoursTab';
import CalendarTab from './tabs/CalendarTab';
import NotificationsTab from './tabs/NotificationsTab';
import ServiceAreasTab from './tabs/ServiceAreasTab';

type HourRow = { day_of_week: number; open_time: string; close_time: string; is_closed: boolean };
type AreaRow = { id: string; zip_code: string };

type Props = {
  initialTab?: string | undefined;
  calendarStatus?: string | undefined;
  calendarError?: string | undefined;
  tenant: { name: string; address: string | null; phone: string | null; timezone: string };
  notificationConfig: { email_new_lead: boolean };
  calendarConnected: boolean;
  hours: HourRow[];
  areas: AreaRow[];
};

const TABS = [
  { id: 'business-info', label: 'Business Info' },
  { id: 'business-hours', label: 'Business Hours' },
  { id: 'calendar', label: 'Calendar' },
  { id: 'notifications', label: 'Notifications' },
  { id: 'service-areas', label: 'Service Areas' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export default function SettingsTabs({
  initialTab,
  calendarStatus,
  calendarError,
  tenant,
  notificationConfig,
  calendarConnected,
  hours,
  areas,
}: Props) {
  const defaultTab: TabId =
    calendarStatus || calendarError
      ? 'calendar'
      : (TABS.find((t) => t.id === initialTab)?.id ?? 'business-info');

  const [activeTab, setActiveTab] = useState<TabId>(defaultTab);

  return (
    <div>
      <div className="border-b border-gray-200 mb-6">
        <nav className="-mb-px flex gap-6" aria-label="Settings tabs">
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                activeTab === tab.id
                  ? 'border-blue-600 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {activeTab === 'business-info' && <BusinessInfoTab tenant={tenant} />}
      {activeTab === 'business-hours' && <BusinessHoursTab hours={hours} />}
      {activeTab === 'calendar' && (
        <CalendarTab connected={calendarConnected} status={calendarStatus} error={calendarError} />
      )}
      {activeTab === 'notifications' && <NotificationsTab config={notificationConfig} />}
      {activeTab === 'service-areas' && <ServiceAreasTab areas={areas} />}
    </div>
  );
}
