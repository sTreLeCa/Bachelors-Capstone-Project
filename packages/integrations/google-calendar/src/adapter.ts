export interface ExternalEvent {
  id: string;
  startTime: Date;
  endTime: Date;
  title: string;
}

export interface CreateEventParams {
  startTime: Date;
  endTime: Date;
  summary: string;
  description?: string;
}

export interface UpdateEventParams {
  startTime?: Date;
  endTime?: Date;
  summary?: string;
  description?: string;
}

export interface SchedulingAdapter {
  createEvent(params: CreateEventParams): Promise<{ externalEventId: string }>;
  updateEvent(externalEventId: string, params: UpdateEventParams): Promise<void>;
  deleteEvent(externalEventId: string): Promise<void>;
  getEvents(tenantId: string, range: { start: Date; end: Date }): Promise<ExternalEvent[]>;
}
