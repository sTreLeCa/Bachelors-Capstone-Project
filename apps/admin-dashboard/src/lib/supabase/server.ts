import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';

// Server Component / Route Handler client — reads session from cookies.
// Use this for dashboard routes where the user is authenticated via Supabase Auth.
export function createSupabaseServerClient() {
  const cookieStore = cookies();
  return createServerClient(process.env['SUPABASE_URL']!, process.env['SUPABASE_ANON_KEY']!, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
      },
    },
  });
}
