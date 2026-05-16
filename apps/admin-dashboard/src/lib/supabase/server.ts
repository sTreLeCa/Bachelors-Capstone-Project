import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { cookies } from 'next/headers';

// Server Component / Route Handler client — reads session from cookies.
// setAll is wrapped in try/catch because Server Components can read but not write
// cookies; writes only succeed in Server Actions and Route Handlers.
export function createSupabaseServerClient() {
  const cookieStore = cookies();
  return createServerClient(process.env['SUPABASE_URL']!, process.env['SUPABASE_ANON_KEY']!, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component — middleware handles the actual refresh.
        }
      },
    },
  });
}
