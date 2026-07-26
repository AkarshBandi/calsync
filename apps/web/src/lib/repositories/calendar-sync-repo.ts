import { DateTime } from "luxon";
import type { SyncRepository, SyncState, ExternalBusyBlock, CalendarProviderType } from "@calsync/calendar-engine";
import { Db } from "@/db";
import { calendarSyncStates, busyEvents } from "@/db/schema";
import { eq, and, sql } from "drizzle-orm";

export function createSyncRepository(db: Db): SyncRepository {
  return {
    async getSyncState(userId, provider) {
      const row = await db
        .select()
        .from(calendarSyncStates)
        .where(and(eq(calendarSyncStates.userId, userId), eq(calendarSyncStates.provider, provider)))
        .limit(1)
        .then((r) => r[0] ?? null);
      if (!row) return null;
      return {
        userId: row.userId,
        provider: row.provider as CalendarProviderType,
        syncToken: row.syncToken ?? undefined,
        deltaLink: row.deltaLink ?? undefined,
        icalUrl: row.icalUrl ?? undefined,
        lastSynced: DateTime.fromISO(row.lastSynced.toISOString(), { zone: "utc" }),
      };
    },

    async upsertSyncState(state) {
      await db
        .insert(calendarSyncStates)
        .values({
          userId: state.userId,
          provider: state.provider,
          syncToken: state.syncToken ?? null,
          deltaLink: state.deltaLink ?? null,
          icalUrl: state.icalUrl ?? null,
          lastSynced: state.lastSynced.toJSDate(),
        })
        .onConflictDoUpdate({
          target: [calendarSyncStates.userId, calendarSyncStates.provider],
          set: {
            syncToken: sql`excluded.sync_token`,
            deltaLink: sql`excluded.delta_link`,
            icalUrl: sql`excluded.ical_url`,
            lastSynced: sql`excluded.last_synced`,
          },
        });
    },

    async upsertBusyBlocks(blocks) {
      if (blocks.length === 0) return;
      await db
        .insert(busyEvents)
        .values(
          blocks.map((b) => ({
            userId: b.userId,
            provider: b.source,
            externalId: b.externalId,
            originalStart: b.originalStart?.toJSDate() ?? null,
            summary: b.summary,
            busy: b.busy,
            start: b.start.toJSDate(),
            end: b.end.toJSDate(),
            isRecurring: !!b.recurringEventId,
            rrule: null,
          }))
        )
        .onConflictDoNothing({ target: [busyEvents.externalId, busyEvents.originalStart] });
    },

    async deleteBusyBlocksForProvider(userId, provider) {
      await db
        .delete(busyEvents)
        .where(and(eq(busyEvents.userId, userId), eq(busyEvents.provider, provider)));
    },

    async getBusyBlocks(userId, rangeStart, rangeEnd) {
      const rows = await db
        .select()
        .from(busyEvents)
        .where(
          and(
            eq(busyEvents.userId, userId),
            eq(busyEvents.busy, true),
            sql`${busyEvents.start} < ${rangeEnd.toJSDate()}`,
            sql`${busyEvents.end} > ${rangeStart.toJSDate()}`
          )
        );
      return rows.map(
        (r) =>
          ({
            source: r.provider as CalendarProviderType,
            externalId: r.externalId,
            userId: r.userId,
            start: DateTime.fromISO(r.start.toISOString(), { zone: "utc" }),
            end: DateTime.fromISO(r.end.toISOString(), { zone: "utc" }),
            summary: r.summary ?? "",
            busy: r.busy,
          }) as ExternalBusyBlock
      );
    },
  };
}
