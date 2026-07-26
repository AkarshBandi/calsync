import { DateTime } from "luxon";
import { eq, and, or, sql } from "drizzle-orm";
import type { Hold, Booking, HoldStatus, BookingStatus } from "@calsync/booking-engine";
import { Db } from "@/db";
import { holds, bookings } from "@/db/schema";

export function createBookingRepository(db: Db) {
  return {
    async getActiveHolds(userId: string, rangeStart: DateTime, rangeEnd: DateTime) {
      const rows = await db
        .select()
        .from(holds)
        .where(
          and(
            eq(holds.userId, userId),
            eq(holds.status, "active"),
            sql`${holds.slotStart} < ${rangeEnd.toJSDate()}`,
            sql`${holds.slotEnd} > ${rangeStart.toJSDate()}`
          )
        );
      return rows.map(toHold);
    },

    async getConfirmedBookings(userId: string, rangeStart: DateTime, rangeEnd: DateTime) {
      const rows = await db
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.status, "confirmed"),
            or(eq(bookings.hostId, userId), eq(bookings.guestId, userId)),
            sql`${bookings.slotStart} < ${rangeEnd.toJSDate()}`,
            sql`${bookings.slotEnd} > ${rangeStart.toJSDate()}`
          )
        );
      return rows.map(toBooking);
    },

    async insertHold(hold: Omit<Hold, "id" | "createdAt">) {
      const row = await db
        .insert(holds)
        .values({
          slotStart: hold.slotStart.toJSDate(),
          slotEnd: hold.slotEnd.toJSDate(),
          userId: hold.userId,
          status: hold.status,
          expiresAt: hold.expiresAt.toJSDate(),
          bookingId: null,
        })
        .returning();
      return toHold(row[0]);
    },

    async updateHoldStatus(id: string, status: HoldStatus) {
      await db.update(holds).set({ status }).where(eq(holds.id, id));
    },

    async insertBooking(booking: Omit<Booking, "id" | "createdAt" | "updatedAt">) {
      const row = await db
        .insert(bookings)
        .values({
          slotStart: booking.slotStart.toJSDate(),
          slotEnd: booking.slotEnd.toJSDate(),
          hostId: booking.hostId,
          guestId: booking.guestId,
          status: booking.status,
          holdToken: booking.holdToken ?? null,
          paymentIntentId: null,
        })
        .returning();
      return toBooking(row[0]);
    },

    async updateBookingStatus(id: string, status: BookingStatus) {
      await db
        .update(bookings)
        .set({ status, updatedAt: new Date() })
        .where(eq(bookings.id, id));
    },

    async findBooking(id: string) {
      const row = await db
        .select()
        .from(bookings)
        .where(eq(bookings.id, id))
        .limit(1)
        .then((r) => r[0] ?? null);
      return row ? toBooking(row) : null;
    },

    async findHold(id: string) {
      const row = await db
        .select()
        .from(holds)
        .where(eq(holds.id, id))
        .limit(1)
        .then((r) => r[0] ?? null);
      return row ? toHold(row) : null;
    },
  };
}

function toHold(row: typeof holds.$inferSelect): Hold {
  return {
    id: row.id,
    slotStart: DateTime.fromISO(row.slotStart.toISOString(), { zone: "utc" }),
    slotEnd: DateTime.fromISO(row.slotEnd.toISOString(), { zone: "utc" }),
    userId: row.userId,
    status: row.status as HoldStatus,
    createdAt: DateTime.fromISO(row.createdAt.toISOString(), { zone: "utc" }),
    expiresAt: DateTime.fromISO(row.expiresAt.toISOString(), { zone: "utc" }),
  };
}

function toBooking(row: typeof bookings.$inferSelect): Booking {
  return {
    id: row.id,
    slotStart: DateTime.fromISO(row.slotStart.toISOString(), { zone: "utc" }),
    slotEnd: DateTime.fromISO(row.slotEnd.toISOString(), { zone: "utc" }),
    hostId: row.hostId,
    guestId: row.guestId,
    status: row.status as BookingStatus,
    holdToken: row.holdToken ?? null,
    paymentIntentId: row.paymentIntentId ?? null,
    createdAt: DateTime.fromISO(row.createdAt.toISOString(), { zone: "utc" }),
    updatedAt: DateTime.fromISO(row.updatedAt.toISOString(), { zone: "utc" }),
  };
}
