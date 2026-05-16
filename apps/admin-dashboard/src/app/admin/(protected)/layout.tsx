import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';

type Role = 'admin' | 'staff' | 'tech';

const NAV_ITEMS: { href: string; label: string; roles: Role[] }[] = [
  { href: '/admin/leads', label: 'Leads', roles: ['admin', 'staff', 'tech'] },
  { href: '/admin/appointments', label: 'Appointments', roles: ['admin', 'staff', 'tech'] },
  { href: '/admin/calls', label: 'Calls', roles: ['admin', 'staff', 'tech'] },
  { href: '/admin/contacts', label: 'Contacts', roles: ['admin', 'staff', 'tech'] },
  { href: '/admin/settings', label: 'Settings', roles: ['admin'] },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Middleware handles the primary redirect; this is a safety net for misconfigured
  // deployments where middleware is bypassed.
  if (!user) redirect('/admin/login');

  const service = createServiceClient();
  const { data: tenantUserRaw } = await service
    .from('tenant_users')
    .select('tenant_id, role')
    .eq('user_id', user.id)
    .single();

  const tenantUser = tenantUserRaw as { tenant_id: string; role: string } | null;
  const role: Role = (tenantUser?.role as Role) ?? 'staff';

  const { data: tenantRaw } = tenantUser
    ? await service.from('tenants').select('name').eq('id', tenantUser.tenant_id).single()
    : { data: null };

  const tenantName = (tenantRaw as { name: string } | null)?.name ?? user.email ?? 'My Business';

  const visibleNav = NAV_ITEMS.filter((item) => item.roles.includes(role));

  async function handleSignOut() {
    'use server';
    const sb = createSupabaseServerClient();
    await sb.auth.signOut();
    redirect('/admin/login');
  }

  return (
    <div className="flex h-screen overflow-hidden bg-gray-50">
      <aside className="flex w-56 shrink-0 flex-col border-r border-gray-200 bg-white">
        <div className="flex h-14 items-center border-b border-gray-200 px-4">
          <span className="truncate text-sm font-semibold text-gray-900" title={tenantName}>
            {tenantName}
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto px-2 py-3">
          {visibleNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex items-center rounded-md px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 hover:text-gray-900"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="border-t border-gray-200 p-4">
          <p className="truncate text-xs text-gray-500" title={user.email}>
            {user.email}
          </p>
          <form action={handleSignOut} className="mt-2">
            <button type="submit" className="text-xs font-medium text-red-600 hover:text-red-700">
              Sign out
            </button>
          </form>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto p-6">{children}</main>
    </div>
  );
}
