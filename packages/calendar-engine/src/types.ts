import { DateTime } from 'luxon';

export type CalendarProviderType = 'google' | 'microsoft' | 'ical';

export interface ExternalBusyBlock {
  source: CalendarProviderType;
  externalId: string;
  userId: string;
  start: DateTime;
  end: DateTime;
  summary: string;
  busy: boolean;
  recurringEventId?: string;
  originalStart?: DateTime;
}

export interface SyncState {
  userId: string;
  provider: CalendarProviderType;
  syncToken?: string;
  deltaLink?: string;
  icalUrl?: string;
  lastSynced: DateTime;
}

export interface SyncRepository {
  getSyncState(userId: string, provider: CalendarProviderType): Promise<SyncState | null>;
  upsertSyncState(state: SyncState): Promise<void>;
  upsertBusyBlocks(blocks: ExternalBusyBlock[]): Promise<void>;
  deleteBusyBlocksForProvider(userId: string, provider: CalendarProviderType): Promise<void>;
  getBusyBlocks(userId: string, rangeStart: DateTime, rangeEnd: DateTime): Promise<ExternalBusyBlock[]>;
}

export interface GoogleCalendarEvent {
  id: string;
  summary?: string;
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
  transparency?: 'opaque' | 'transparent';
  recurrence?: string[];
  exdate?: string[];
  recurringEventId?: string;
  originalStartTime?: { dateTime?: string; date?: string };
  status?: string;
}

export interface MSGraphEvent {
  id: string;
  subject?: string;
  start: { dateTime: string; timeZone?: string };
  end: { dateTime: string; timeZone?: string };
  isAllDay?: boolean;
  showAs?: 'busy' | 'free' | 'tentative' | 'oof';
  isCancelled?: boolean;
  recurrence?: unknown;
  seriesMasterId?: string;
  originalStartTime?: { dateTime: string; timeZone?: string };
}
