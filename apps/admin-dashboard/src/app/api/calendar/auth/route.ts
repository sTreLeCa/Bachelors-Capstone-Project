import { google } from 'googleapis';
import { NextResponse } from 'next/server';
import { createServerClient } from '@repo/db'; // Adjust if your import path is slightly different

export async function GET(request: Request) {
  // 1. Verify user is logged in
  const supabase = await createServerClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session) {
    return NextResponse.redirect(new URL('/admin/login', request.url));
  }

  // 2. Configure OAuth2 Client
  const oauth2Client = new google.auth.OAuth2(
    process.env.GOOGLE_CALENDAR_CLIENT_ID,
    process.env.GOOGLE_CALENDAR_CLIENT_SECRET,
    process.env.GOOGLE_CALENDAR_REDIRECT_URI,
  );

  // 3. Generate Auth URL
  const url = oauth2Client.generateAuthUrl({
    access_type: 'offline', // CRITICAL: This forces Google to send a refresh_token
    prompt: 'consent', // CRITICAL: Forces consent screen to ensure refresh_token is always returned
    scope: ['https://www.googleapis.com/auth/calendar'],
  });

  return NextResponse.redirect(url);
}
