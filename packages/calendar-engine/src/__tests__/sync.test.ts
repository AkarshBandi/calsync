import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { syncCalendar, getBusyBlocks } from '../sync';
import type { ExternalBusyBlock, SyncState, SyncRepository, CalendarProviderType } from '../types';

function makeBlock(overrides: Partial<ExternalBusyBlock> = {}): ExternalBusyBlock {
  return {
    source: 'google',
    externalId: 'ext-1',
    userId: 'user-1',
    start: DateTime.fromISO('2024-01-15T09:00:00Z'),
    end: DateTime.fromISO('2024-01-15T10:00:00Z'),
    summary: 'Test',
    busy: true,
    ...overrides,
  };
}

function createMockRepo(): SyncRepository & {
  syncStates: Map<string, SyncState>;
  blocks: ExternalBusyBlock[];
} {
  const store = {
    syncStates: new Map<string, SyncState>(),
    blocks: [] as ExternalBusyBlock[],
  };

  return {
    ...store,
    async getSyncState(userId: string, provider: CalendarProviderType) {
      return store.syncStates.get(`${userId}:${provider}`) ?? null;
    },
    async upsertSyncState(state: SyncState) {
      store.syncStates.set(`${state.userId}:${state.provider}`, state);
    },
    async upsertBusyBlocks(blocks: ExternalBusyBlock[]) {
      store.blocks.push(...blocks);
    },
    async deleteBusyBlocksForProvider(userId: string, provider: CalendarProviderType) {
      for (let i = store.blocks.length - 1; i >= 0; i--) {
        const b = store.blocks[i];
        if (b.userId === userId && b.source === provider) {
          store.blocks.splice(i, 1);
        }
      }
    },
    async getBusyBlocks(userId: string, rangeStart: DateTime, rangeEnd: DateTime) {
      return store.blocks.filter(
        b => b.userId === userId && b.start <= rangeEnd && b.end >= rangeStart
      );
    },
  };
}

describe('syncCalendar', () => {
  it('fetches, stores, and returns blocks within range', async () => {
    const repo = createMockRepo();
    const blocks = [
      makeBlock({ start: DateTime.fromISO('2024-01-15T09:00:00Z'), end: DateTime.fromISO('2024-01-15T10:00:00Z') }),
      makeBlock({ start: DateTime.fromISO('2024-01-16T09:00:00Z'), end: DateTime.fromISO('2024-01-16T10:00:00Z') }),
    ];

    const result = await syncCalendar(
      'user-1', 'google',
      DateTime.fromISO('2024-01-15', { zone: 'UTC' }),
      DateTime.fromISO('2024-01-17', { zone: 'UTC' }),
      repo,
      async () => blocks
    );

    expect(result).toHaveLength(2);
    expect(repo.blocks).toHaveLength(2);
  });

  it('filters out blocks outside the date range', async () => {
    const repo = createMockRepo();
    const blocks = [
      makeBlock({ start: DateTime.fromISO('2024-01-10T09:00:00Z'), end: DateTime.fromISO('2024-01-10T10:00:00Z') }),
      makeBlock({ start: DateTime.fromISO('2024-01-20T09:00:00Z'), end: DateTime.fromISO('2024-01-20T10:00:00Z') }),
    ];

    const result = await syncCalendar(
      'user-1', 'google',
      DateTime.fromISO('2024-01-15', { zone: 'UTC' }),
      DateTime.fromISO('2024-01-16', { zone: 'UTC' }),
      repo,
      async () => blocks
    );

    expect(result).toHaveLength(0);
  });

  it('deletes old blocks before upserting new ones', async () => {
    const repo = createMockRepo();
    repo.blocks.push(makeBlock({ externalId: 'old-1' }));

    await syncCalendar(
      'user-1', 'google',
      DateTime.fromISO('2024-01-15', { zone: 'UTC' }),
      DateTime.fromISO('2024-01-17', { zone: 'UTC' }),
      repo,
      async () => [makeBlock({ externalId: 'new-1' })]
    );

    expect(repo.blocks).toHaveLength(1);
    expect(repo.blocks[0].externalId).toBe('new-1');
  });

  it('updates sync state after sync', async () => {
    const repo = createMockRepo();

    await syncCalendar(
      'user-1', 'google',
      DateTime.fromISO('2024-01-15', { zone: 'UTC' }),
      DateTime.fromISO('2024-01-16', { zone: 'UTC' }),
      repo,
      async () => []
    );

    const state = await repo.getSyncState('user-1', 'google');
    expect(state).not.toBeNull();
    expect(state!.provider).toBe('google');
    expect(state!.lastSynced).toBeDefined();
  });

  it('preserves existing sync tokens', async () => {
    const repo = createMockRepo();
    await repo.upsertSyncState({
      userId: 'user-1',
      provider: 'google',
      syncToken: 'existing-token',
      lastSynced: DateTime.utc(),
    });

    await syncCalendar(
      'user-1', 'google',
      DateTime.fromISO('2024-01-15', { zone: 'UTC' }),
      DateTime.fromISO('2024-01-16', { zone: 'UTC' }),
      repo,
      async () => []
    );

    const state = await repo.getSyncState('user-1', 'google');
    expect(state!.syncToken).toBe('existing-token');
  });
});

describe('getBusyBlocks', () => {
  it('returns only busy blocks', async () => {
    const repo = createMockRepo();
    repo.blocks.push(
      makeBlock({ busy: true, start: DateTime.fromISO('2024-01-15T09:00:00Z'), end: DateTime.fromISO('2024-01-15T10:00:00Z') }),
      makeBlock({ busy: false, start: DateTime.fromISO('2024-01-15T11:00:00Z'), end: DateTime.fromISO('2024-01-15T12:00:00Z') }),
    );

    const result = await getBusyBlocks(
      'user-1',
      DateTime.fromISO('2024-01-15', { zone: 'UTC' }),
      DateTime.fromISO('2024-01-16', { zone: 'UTC' }),
      repo
    );

    expect(result).toHaveLength(1);
    expect(result[0].busy).toBe(true);
  });

  it('returns blocks within date range', async () => {
    const repo = createMockRepo();
    repo.blocks.push(
      makeBlock({ start: DateTime.fromISO('2024-01-14T09:00:00Z'), end: DateTime.fromISO('2024-01-14T10:00:00Z') }),
      makeBlock({ start: DateTime.fromISO('2024-01-15T09:00:00Z'), end: DateTime.fromISO('2024-01-15T10:00:00Z') }),
      makeBlock({ start: DateTime.fromISO('2024-01-16T09:00:00Z'), end: DateTime.fromISO('2024-01-16T10:00:00Z') }),
    );

    const result = await getBusyBlocks(
      'user-1',
      DateTime.fromISO('2024-01-15', { zone: 'UTC' }),
      DateTime.fromISO('2024-01-16', { zone: 'UTC' }),
      repo
    );

    expect(result).toHaveLength(1);
  });

  it('returns empty when no blocks exist', async () => {
    const repo = createMockRepo();
    const result = await getBusyBlocks(
      'user-1',
      DateTime.fromISO('2024-01-15', { zone: 'UTC' }),
      DateTime.fromISO('2024-01-16', { zone: 'UTC' }),
      repo
    );
    expect(result).toEqual([]);
  });
});
