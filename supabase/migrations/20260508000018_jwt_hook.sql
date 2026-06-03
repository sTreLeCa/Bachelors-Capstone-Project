-- Migration 018: Custom access token hook
-- Promotes app_metadata.tenant_id to a top-level JWT claim so that
-- RLS policies using (auth.jwt() ->> 'tenant_id') can resolve the value.
-- After applying this migration, enable the hook in Supabase Auth:
--   Dashboard → Authentication → Hooks → Custom Access Token
--   → select function: public.custom_access_token_hook

CREATE OR REPLACE FUNCTION public.custom_access_token_hook(event jsonb)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  claims   jsonb;
  tenant   text;
BEGIN
  claims := event -> 'claims';
  tenant := event -> 'claims' -> 'app_metadata' ->> 'tenant_id';
  IF tenant IS NOT NULL THEN
    claims := jsonb_set(claims, '{tenant_id}', to_jsonb(tenant));
  END IF;
  RETURN jsonb_set(event, '{claims}', claims);
END;
$$;

GRANT EXECUTE ON FUNCTION public.custom_access_token_hook TO supabase_auth_admin;
REVOKE EXECUTE ON FUNCTION public.custom_access_token_hook FROM authenticated, anon, public;
