import { google } from 'googleapis';
import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { cookies } from 'next/headers';

function clearOAuthStateCookie(response: NextResponse): void {
  response.cookies.set('oauth_state', '', { maxAge: 0, path: '/' });
}

export async function GET(request: Request) {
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

  // 2. Exchange code for tokens
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CALENDAR_CLIENT_ID,
    process.env.GOOGLE_CALENDAR_CLIENT_SECRET,
    process.env.GOOGLE_CALENDAR_REDIRECT_URI,
  );

  try {
    const { tokens } = await oauth2Client.getToken(code);

    // 3. Store ONLY the refresh token (never the access token)
    if (!tokens.refresh_token) {
      const response = NextResponse.redirect(
        new URL('/admin/settings?error=NoRefreshToken', request.url),
      );
      clearOAuthStateCookie(response);
      return response;
    }

    // Fetch the tenant_settings row ID first so we can update it
    // (RLS automatically scopes this SELECT to the correct tenant_id)
    const { data: settings } = await supabase.from('tenant_settings').select('id').single();

    if (settings) {
      await supabase
        .from('tenant_settings')
        .update({
          calendar_config: { refresh_token: tokens.refresh_token },
        })
        .eq('id', settings.id);
    }

    const response = NextResponse.redirect(
      new URL('/admin/settings?calendar=connected', request.url),
    );
    clearOAuthStateCookie(response);
    return response;
  } catch (error) {
    console.error('OAuth callback error:', error);
    const response = NextResponse.redirect(
      new URL('/admin/settings?error=OAuthFailed', request.url),
    );
    clearOAuthStateCookie(response);
    return response;
  }
}
