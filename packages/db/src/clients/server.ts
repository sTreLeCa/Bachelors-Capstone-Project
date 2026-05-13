import { createClient } from '@supabase/supabase-js';

/**
 * Creates a Supabase client scoped to a single user JWT (respects RLS).
 * Pass the JWT from the incoming request to have RLS filter rows by
 * the tenant_id and role embedded in the token.
 * When jwt is omitted the client uses the anon key with no user context.
 */
export function createServerClient(jwt?: string) {
  const options = jwt ? { global: { headers: { Authorization: `Bearer ${jwt}` } } } : undefined;

  return createClient(process.env['SUPABASE_URL']!, process.env['SUPABASE_ANON_KEY']!, options);
}
