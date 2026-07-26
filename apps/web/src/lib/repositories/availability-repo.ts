import { eq, and } from "drizzle-orm";
import type { AvailabilitySchedule, DateOverride, WeekMask, DayMask } from "@calsync/availability-engine";
import { Db } from "@/db";
import { availabilitySchedules, dateOverrides } from "@/db/schema";

function emptyWeekMask() {
  return [0n, 0n, 0n, 0n, 0n, 0n, 0n] as unknown as WeekMask;
}

export function createAvailabilityRepository(db: Db) {
  return {
    async getScheduleByUserId(userId: string) {
      const row = await db
        .select()
        .from(availabilitySchedules)
        .where(eq(availabilitySchedules.userId, userId))
        .limit(1)
        .then((r) => r[0] ?? null);
      if (!row) return null;

      const overrides = await db
        .select()
        .from(dateOverrides)
        .where(eq(dateOverrides.scheduleId, row.id));

      return toSchedule(row, overrides);
    },

    async upsertSchedule(
      userId: string,
      schedule: Omit<AvailabilitySchedule, "id" | "dateOverrides" | "userId">
    ) {
      const existing = await db
        .select({ id: availabilitySchedules.id })
        .from(availabilitySchedules)
        .where(eq(availabilitySchedules.userId, userId))
        .limit(1)
        .then((r) => r[0] ?? null);

      if (existing) {
        const row = await db
          .update(availabilitySchedules)
          .set({
            name: schedule.name,
            timezone: schedule.timezone,
            weekMask: schedule.weekMask as any,
            bufferBefore: schedule.bufferBefore,
            bufferAfter: schedule.bufferAfter,
          })
          .where(eq(availabilitySchedules.id, existing.id))
          .returning({ id: availabilitySchedules.id });
        return row[0].id;
      }

      const row = await db
        .insert(availabilitySchedules)
        .values({
          userId,
          name: schedule.name,
          timezone: schedule.timezone,
          weekMask: schedule.weekMask as any,
          bufferBefore: schedule.bufferBefore,
          bufferAfter: schedule.bufferAfter,
        })
        .returning({ id: availabilitySchedules.id });
      return row[0].id;
    },

    async upsertDateOverride(scheduleId: string, override: DateOverride) {
      const existing = await db
        .select({ id: dateOverrides.id })
        .from(dateOverrides)
        .where(and(eq(dateOverrides.scheduleId, scheduleId), eq(dateOverrides.date, override.date)))
        .limit(1)
        .then((r) => r[0] ?? null);

      if (existing) {
        await db
          .update(dateOverrides)
          .set({ weekMask: override.weekMask as any })
          .where(eq(dateOverrides.id, existing.id));
      } else {
        await db
          .insert(dateOverrides)
          .values({ scheduleId, date: override.date, weekMask: override.weekMask as any });
      }
    },
  };
}

function toSchedule(
  row: typeof availabilitySchedules.$inferSelect,
  overrideRows: (typeof dateOverrides.$inferSelect)[]
): AvailabilitySchedule {
  return {
    id: row.id,
    userId: row.userId,
    name: row.name,
    timezone: row.timezone,
    weekMask: (row.weekMask ?? emptyWeekMask()) as unknown as WeekMask,
    dateOverrides: overrideRows.map(
      (o): DateOverride => ({
        date: o.date,
        weekMask: o.weekMask as unknown as WeekMask | null,
      })
    ),
    bufferBefore: row.bufferBefore,
    bufferAfter: row.bufferAfter,
  };
}
