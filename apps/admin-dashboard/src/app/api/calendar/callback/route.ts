import { google } from 'googleapis';
import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { createServiceClient } from '@repo/db';
import { cookies } from 'next/headers';

function clearOAuthStateCookie(response: NextResponse): void {
  response.cookies.set('oauth_state', '', { maxAge: 0, path: '/' });
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const code = url.searchParams.get('code');
    const state = url.searchParams.get('state');

    const cookieStore = cookies();
    const oauthStateCookie = cookieStore.get('oauth_state')?.value;

    if (state !== oauthStateCookie || !state) {
      const response = NextResponse.redirect(
        new URL('/admin/settings?error=InvalidState', request.url),
      );
      clearOAuthStateCookie(response);
      return response;
    }

    if (!code) {
      return NextResponse.redirect(new URL('/admin/settings?error=NoCode', request.url));
    }

    // 1. Verify user is logged in
    const supabase = createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.redirect(new URL('/admin/login', request.url));
    }

    // 2. Look up tenant via service client with explicit tenant_id filter
    const service = createServiceClient();
    const { data: tenantUser } = await service
      .from('tenant_users')
      .select('tenant_id')
      .eq('user_id', user.id)
      .single();

    if (!tenantUser) {
      return NextResponse.redirect(new URL('/admin/login', request.url));
    }

    const tenantId = (tenantUser as unknown as { tenant_id: string }).tenant_id;

    // 3. Exchange code for tokens
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CALENDAR_CLIENT_ID,
      process.env.GOOGLE_CALENDAR_CLIENT_SECRET,
      process.env.GOOGLE_CALENDAR_REDIRECT_URI,
    );

    const { tokens } = await oauth2Client.getToken(code);

    // 4. Store ONLY the refresh token (never the access token)
    if (!tokens.refresh_token) {
      const response = NextResponse.redirect(
        new URL('/admin/settings?error=NoRefreshToken', request.url),
      );
      clearOAuthStateCookie(response);
      return response;
    }

    // 5. Persist refresh token — service client bypasses RLS, explicit tenant_id required
    // #region agent log
    const callbackSupabaseHost = new URL(process.env['SUPABASE_URL']!).host;
    const callbackTokenTail = tokens.refresh_token.slice(-6);
    console.log(
      '[dbg][calendar/callback] supabaseHost=',
      callbackSupabaseHost,
      'tokenTail=',
      callbackTokenTail,
      'tenant=',
      tenantId,
      'redirectUri=',
      process.env.GOOGLE_CALENDAR_REDIRECT_URI,
    );
    fetch('http://127.0.0.1:7663/ingest/8d498ad7-6016-461a-842d-005e7e064291', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': '3f839c' },
      body: JSON.stringify({
        sessionId: '3f839c',
        location: 'calendar/callback/route.ts:78',
        message: 'calendar callback persisting token',
        data: {
          supabaseHost: callbackSupabaseHost,
          tokenTail: callbackTokenTail,
          tenantId,
          redirectUri: process.env.GOOGLE_CALENDAR_REDIRECT_URI ?? null,
        },
        timestamp: Date.now(),
        hypothesisId: 'B',
        runId: 'pre-fix',
      }),
    }).catch(() => {});
    // #endregion
    const { error: updateError } = await service
      .from('tenant_settings')
      .update({ calendar_config: { refresh_token: tokens.refresh_token } })
      .eq('tenant_id', tenantId);

    if (updateError) {
      console.error('[calendar/callback] Failed to persist refresh token', updateError);
      const response = NextResponse.redirect(
        new URL('/admin/settings?error=TokenSaveFailed', request.url),
      );
      clearOAuthStateCookie(response);
      return response;
    }

    const response = NextResponse.redirect(
      new URL('/admin/settings?calendar=connected', request.url),
    );
    clearOAuthStateCookie(response);
    return response;
  } catch (error) {
    console.error('OAuth callback error:', error);
    return NextResponse.redirect(new URL('/admin/settings?error=OAuthFailed', request.url));
  }
}
