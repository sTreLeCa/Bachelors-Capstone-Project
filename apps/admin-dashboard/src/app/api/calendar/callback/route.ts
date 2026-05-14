import { google } from 'googleapis';
import { NextResponse } from 'next/server';
import { createServerClient } from '@repo/db';

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');

  if (!code) {
    return NextResponse.redirect(new URL('/admin/settings?error=NoCode', request.url));
  }

  // 1. Verify user is logged in
  const supabase = await createServerClient();
  const { data: { session } } = await supabase.auth.getSession();
  
  if (!session) {
    return NextResponse.redirect(new URL('/admin/login', request.url));
  }

  // 2. Exchange code for tokens
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CALENDAR_CLIENT_ID,
    process.env.GOOGLE_CALENDAR_CLIENT_SECRET,
    process.env.GOOGLE_CALENDAR_REDIRECT_URI
  );

  try {
    const { tokens } = await oauth2Client.getToken(code);
    
    // 3. Store ONLY the refresh token (never the access token)
    if (tokens.refresh_token) {
      // Fetch the tenant_settings row ID first so we can update it 
      // (RLS automatically scopes this SELECT to the correct tenant_id)
      const { data: settings } = await supabase
        .from('tenant_settings')
        .select('id')
        .single();

      if (settings) {
        await supabase
          .from('tenant_settings')
          .update({
            calendar_config: { refresh_token: tokens.refresh_token }
          })
          .eq('id', settings.id);
      }
    }

    return NextResponse.redirect(new URL('/admin/settings?calendar=connected', request.url));
  } catch (error) {
    console.error('OAuth callback error:', error);
    return NextResponse.redirect(new URL('/admin/settings?error=OAuthFailed', request.url));
  }
}