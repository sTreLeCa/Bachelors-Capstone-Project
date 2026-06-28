import { google } from 'googleapis';
import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { randomBytes } from 'crypto';

export async function GET(request: Request) {
  // 1. Verify user is logged in
  const supabase = createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.redirect(new URL('/admin/login', request.url));
  }

  // 2. Configure OAuth2 Client
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CALENDAR_CLIENT_ID,
    process.env.GOOGLE_CALENDAR_CLIENT_SECRET,
    process.env.GOOGLE_CALENDAR_REDIRECT_URI,
  );

  // #region agent log
  console.log(
    '[dbg][calendar/auth] redirectUri=',
    process.env.GOOGLE_CALENDAR_REDIRECT_URI,
    'supabaseHost=',
    process.env['SUPABASE_URL'] ? new URL(process.env['SUPABASE_URL']).host : 'missing',
  );
  // #endregion

  // 3. Generate Auth URL
  const state = randomBytes(16).toString('hex');
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline', // CRITICAL: This forces Google to send a refresh_token
    prompt: 'consent', // CRITICAL: Forces consent screen to ensure refresh_token is always returned
    scope: ['https://www.googleapis.com/auth/calendar'],
    state,
  });

  const response = NextResponse.redirect(url);
  response.cookies.set('oauth_state', state, {
    httpOnly: true,
    maxAge: 600,
    sameSite: 'lax',
    secure: true,
  });
  return response;
}
