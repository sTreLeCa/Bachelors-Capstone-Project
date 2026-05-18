import { google, calendar_v3 } from 'googleapis';
import { SchedulingAdapter, CreateEventParams, UpdateEventParams, ExternalEvent } from './adapter';

export class GoogleCalendarAdapter implements SchedulingAdapter {
  private calendar: calendar_v3.Calendar;

  constructor(refreshToken: string) {
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CALENDAR_CLIENT_ID,
      process.env.GOOGLE_CALENDAR_CLIENT_SECRET,
    );

    // Set the tenant-specific refresh token
    oauth2Client.setCredentials({ refresh_token: refreshToken });

    this.calendar = google.calendar({ version: 'v3', auth: oauth2Client });
  }

  /**
   * Exponential backoff wrapper for Google API rate limits (429) and server errors (5xx)
   */
  private async withBackoff<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
    let attempt = 0;
    while (attempt < maxRetries) {
      try {
        return await fn();
      } catch (error: unknown) {
        const status =
          (error as { response?: { status?: number } })?.response?.status ??
          (error as { code?: number })?.code ??
          0;

        if ((status === 429 || status >= 500) && attempt < maxRetries - 1) {
          // Exponential backoff: 1s, 2s, 4s + random jitter
          const delay = Math.pow(2, attempt) * 1000 + Math.random() * 1000;
          await new Promise((res) => setTimeout(res, delay));
          attempt++;
        } else {
          throw error;
        }
      }
    }
    throw new Error('Unreachable');
  }

  async createEvent(params: CreateEventParams): Promise<{ externalEventId: string }> {
    const res = await this.withBackoff(() =>
      this.calendar.events.insert({
        calendarId: 'primary',
        requestBody: {
          summary: params.summary,
          // Conditionally spread the description to avoid passing 'undefined'
          ...(params.description !== undefined ? { description: params.description } : {}),
          start: { dateTime: params.startTime.toISOString() },
          end: { dateTime: params.endTime.toISOString() },
        },
      }),
    );
    return { externalEventId: res.data.id! };
  }

  async updateEvent(externalEventId: string, params: UpdateEventParams): Promise<void> {
    try {
      await this.withBackoff(() =>
        this.calendar.events.patch({
          calendarId: 'primary',
          eventId: externalEventId,
          requestBody: {
            // Conditionally spread properties to avoid 'undefined' assignment errors
            ...(params.summary !== undefined ? { summary: params.summary } : {}),
            ...(params.description !== undefined ? { description: params.description } : {}),
            ...(params.startTime ? { start: { dateTime: params.startTime.toISOString() } } : {}),
            ...(params.endTime ? { end: { dateTime: params.endTime.toISOString() } } : {}),
          },
        }),
      );
    } catch (error: unknown) {
      const status =
        (error as { response?: { status?: number } })?.response?.status ??
        (error as { code?: number })?.code;
      if (status === 404) {
        console.warn(
          `[GoogleCalendarAdapter] updateEvent: Event ${externalEventId} not found. Skipping update.`,
        );
        return;
      }
      throw error;
    }
  }

  async deleteEvent(externalEventId: string): Promise<void> {
    try {
      await this.withBackoff(() =>
        this.calendar.events.delete({
          calendarId: 'primary',
          eventId: externalEventId,
        }),
      );
    } catch (error: unknown) {
      const status =
        (error as { response?: { status?: number } })?.response?.status ??
        (error as { code?: number })?.code;
      if (status === 404) {
        console.warn(
          `[GoogleCalendarAdapter] deleteEvent: Event ${externalEventId} not found. Skipping delete.`,
        );
        return;
      }
      throw error;
    }
  }

  async getEvents(_tenantId: string, range: { start: Date; end: Date }): Promise<ExternalEvent[]> {
    // _tenantId can be used for contextual logging if necessary
    const res = await this.withBackoff(() =>
      this.calendar.events.list({
        calendarId: 'primary',
        timeMin: range.start.toISOString(),
        timeMax: range.end.toISOString(),
        singleEvents: true,
        orderBy: 'startTime',
      }),
    );

    const items = res.data.items || [];
    return items.map((item) => ({
      id: item.id!,
      startTime: new Date(item.start?.dateTime || item.start?.date || ''),
      endTime: new Date(item.end?.dateTime || item.end?.date || ''),
      title: item.summary || '',
    }));
  }
}
