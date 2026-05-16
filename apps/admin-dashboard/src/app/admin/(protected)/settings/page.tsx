import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';
import SettingsTabs from './SettingsTabs';

type PageProps = {
  searchParams: { tab?: string; calendar?: string; error?: string };
};

type HourRow = {
  day_of_week: number;
  open_time: string;
  close_time: string;
  is_closed: boolean;
};

const DEFAULT_HOURS: HourRow[] = Array.from({ length: 7 }, (_, i) => ({
  day_of_week: i,
  open_time: '09:00',
  close_time: '17:00',
  is_closed: i === 0 || i === 6,
}));

function normalizeTime(t: string): string {
  return t.slice(0, 5);
}

export default async function SettingsPage({ searchParams }: PageProps) {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/admin/login');

  const service = createServiceClient();

  const { data: tenantUserRaw } = await service
    .from('tenant_users')
    .select('tenant_id')
    .eq('user_id', user.id)
    .single();

  const tenantUser = tenantUserRaw as unknown as { tenant_id: string } | null;
  if (!tenantUser) redirect('/admin/login');
  const tenantId = tenantUser.tenant_id;

  const [tenantResult, settingsResult, hoursResult, areasResult] = await Promise.all([
    service.from('tenants').select('name, address, phone, timezone').eq('id', tenantId).single(),
    service
      .from('tenant_settings')
      .select('calendar_config, notification_config')
      .eq('tenant_id', tenantId)
      .single(),
    service
      .from('business_hours')
      .select('day_of_week, open_time, close_time, is_closed')
      .eq('tenant_id', tenantId)
      .order('day_of_week'),
    service
      .from('service_areas')
      .select('id, zip_code')
      .eq('tenant_id', tenantId)
      .order('zip_code'),
  ]);

  const tenant = (tenantResult.data ?? {
    name: '',
    address: null,
    phone: null,
    timezone: 'America/Chicago',
  }) as { name: string; address: string | null; phone: string | null; timezone: string };

  type SettingsData = {
    calendar_config: Record<string, unknown>;
    notification_config: { email_new_lead: boolean };
  };
  const settingsData = settingsResult.data as unknown as SettingsData | null;
  const calConfig = settingsData?.calendar_config ?? {};
  const notifConfig = settingsData?.notification_config ?? { email_new_lead: false };

  const rawHours = (hoursResult.data ?? []) as HourRow[];
  const hoursMap = new Map(rawHours.map((h) => [h.day_of_week, h]));
  const hours = DEFAULT_HOURS.map((def) => {
    const row = hoursMap.get(def.day_of_week);
    if (!row) return def;
    return {
      ...row,
      open_time: normalizeTime(row.open_time),
      close_time: normalizeTime(row.close_time),
    };
  });

  const areas = (areasResult.data ?? []) as Array<{ id: string; zip_code: string }>;

  return (
    <div className="max-w-3xl">
      <h1 className="text-2xl font-semibold text-gray-900 mb-6">Settings</h1>
      <SettingsTabs
        initialTab={searchParams.tab}
        calendarStatus={searchParams.calendar}
        calendarError={searchParams.error}
        tenant={tenant}
        notificationConfig={notifConfig}
        calendarConnected={Boolean(calConfig.refresh_token)}
        hours={hours}
        areas={areas}
      />
    </div>
  );
}
