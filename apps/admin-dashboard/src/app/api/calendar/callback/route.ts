import { google } from 'googleapis';
import { NextResponse } from 'next/server';
import { createServerClient } from '@repo/db';
import { cookies } from 'next/headers';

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
    response.cookies.delete('oauth_state');
    return response;
  }

  if (!code) {
    return NextResponse.redirect(new URL('/admin/settings?error=NoCode', request.url));
  }

  cookieStore.delete('oauth_state'); // Clear the cookie after verification

  // 1. Verify user is logged in
  const supabase = await createServerClient();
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
      return NextResponse.redirect(new URL('/admin/settings?error=NoRefreshToken', request.url));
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

    return NextResponse.redirect(new URL('/admin/settings?calendar=connected', request.url));
  } catch (error) {
    console.error('OAuth callback error:', error);
    return NextResponse.redirect(new URL('/admin/settings?error=OAuthFailed', request.url));
  }
}
