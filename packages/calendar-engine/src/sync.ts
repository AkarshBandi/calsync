import { DateTime } from 'luxon';
import type { ExternalBusyBlock, CalendarProviderType, SyncState, SyncRepository } from './types';

export async function syncCalendar(
  userId: string,
  provider: CalendarProviderType,
  dateFrom: DateTime,
  dateTo: DateTime,
  repo: SyncRepository,
  fetchEvents: (syncState: SyncState | null) => Promise<ExternalBusyBlock[]>
): Promise<ExternalBusyBlock[]> {
  const existingState = await repo.getSyncState(userId, provider);

  const blocks = await fetchEvents(existingState);

  await repo.deleteBusyBlocksForProvider(userId, provider);

  const filtered = blocks.filter(b => {
    return b.start <= dateTo && b.end >= dateFrom;
  });

  if (filtered.length > 0) {
    await repo.upsertBusyBlocks(filtered);
  }

  const newState: SyncState = {
    userId,
    provider,
    lastSynced: DateTime.utc(),
    syncToken: existingState?.syncToken,
    deltaLink: existingState?.deltaLink,
    icalUrl: existingState?.icalUrl,
  };
  await repo.upsertSyncState(newState);

  return filtered;
}

export async function getBusyBlocks(
  userId: string,
  rangeStart: DateTime,
  rangeEnd: DateTime,
  repo: SyncRepository
): Promise<ExternalBusyBlock[]> {
  const blocks = await repo.getBusyBlocks(userId, rangeStart, rangeEnd);
  return blocks.filter(b => b.busy);
}
