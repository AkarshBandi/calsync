"use server";

import { DateTime } from "luxon";
import { getAvailableSlots } from "@calsync/scheduling-engine";
import type { SchedulingContext, Participant } from "@calsync/scheduling-engine";
import { expandToIntervals, intersectAvailability } from "@calsync/availability-engine";
import type { UserIntervals, AvailabilitySchedule } from "@calsync/availability-engine";
import { createDb } from "@/db";
import { createAvailabilityRepository } from "@/lib/repositories/availability-repo";
import { createBookingRepository } from "@/lib/repositories/booking-repo";

const db = createDb(process.env.DATABASE_URL!);
const availRepo = createAvailabilityRepository(db);
const bookingRepo = createBookingRepository(db);

export async function getAvailableSlotsAction(
  participants: {
    userId: string;
    timezone: string;
    preferredTimeOfDay: "morning" | "afternoon" | "evening";
    weight: number;
  }[],
  durationMinutes: number,
  dateFrom: string,
  dateTo: string,
  options?: {
    bufferBeforeMinutes?: number;
    bufferAfterMinutes?: number;
    minNoticeMinutes?: number;
    maxLookaheadDays?: number;
  }
) {
  const now = DateTime.utc();
  const rangeStart = DateTime.fromISO(dateFrom, { zone: "utc" });
  const rangeEnd = DateTime.fromISO(dateTo, { zone: "utc" });

  const schedules = new Map<string, AvailabilitySchedule | null>();
  for (const p of participants) {
    const schedule = await availRepo.getScheduleByUserId(p.userId);
    schedules.set(p.userId, schedule);
  }

  const context: SchedulingContext = {
    participants: participants.map((p) => ({
      userId: p.userId,
      timezone: p.timezone,
      preferredTimeOfDay: p.preferredTimeOfDay,
      weight: p.weight,
    })),
    durationMinutes,
    bufferBeforeMinutes: options?.bufferBeforeMinutes ?? 0,
    bufferAfterMinutes: options?.bufferAfterMinutes ?? 0,
    minNoticeMinutes: options?.minNoticeMinutes ?? 0,
    maxLookaheadDays: options?.maxLookaheadDays ?? 14,
  };

  const slots = getAvailableSlots(
    context,
    now,
    (userId) => ({
      bookings: [],
      holds: [],
      externalBlocks: [],
    }),
    (participants) => {
      const userIntervals: UserIntervals[] = [];
      for (const p of participants) {
        const schedule = schedules.get(p.userId);
        if (!schedule) continue;
        const intervals = expandToIntervals(
          schedule.weekMask,
          schedule.dateOverrides,
          rangeStart,
          rangeEnd,
          schedule.timezone
        );
        userIntervals.push({ userId: p.userId, intervals });
      }
      if (userIntervals.length === 0) return [];
      if (userIntervals.length === 1) return userIntervals[0].intervals;
      return intersectAvailability(userIntervals);
    }
  );

  return slots.map((s) => ({
    start: s.start.toISO(),
    end: s.end.toISO(),
    score: s.score,
    breakdown: s.breakdown,
  }));
}
