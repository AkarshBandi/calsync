"use server";

import { DateTime } from "luxon";
import {
  createHoldLogic,
  confirmBookingLogic,
  cancelBookingLogic,
} from "@calsync/booking-engine";
import type { Booking, Hold } from "@calsync/booking-engine";
import { createDb } from "@/db";
import { createBookingRepository } from "@/lib/repositories/booking-repo";

const db = createDb(process.env.DATABASE_URL!);
const bookingRepo = createBookingRepository(db);

export async function createBookingAction(params: {
  hostId: string;
  guestId: string;
  slotStart: string;
  slotEnd: string;
}) {
  const now = DateTime.utc();
  const slotStart = DateTime.fromISO(params.slotStart, { zone: "utc" });
  const slotEnd = DateTime.fromISO(params.slotEnd, { zone: "utc" });

  const existingBookings = await bookingRepo.getConfirmedBookings(
    params.hostId,
    slotStart,
    slotEnd
  );
  const existingHolds = await bookingRepo.getActiveHolds(
    params.hostId,
    slotStart,
    slotEnd
  );

  const holdResult = createHoldLogic(slotStart, slotEnd, params.hostId, existingBookings, existingHolds, now);
  if (!holdResult.ok) {
    return { error: holdResult.error };
  }

  const persistedHold = await bookingRepo.insertHold(holdResult.value);

  const confirmResult = confirmBookingLogic(
    persistedHold,
    params.hostId,
    params.guestId,
    existingBookings,
    existingHolds,
    now
  );

  if (!confirmResult.ok) {
    await bookingRepo.updateHoldStatus(persistedHold.id, "released");
    return { error: confirmResult.error };
  }

  const persistedBooking = await bookingRepo.insertBooking(confirmResult.value);
  await bookingRepo.updateHoldStatus(persistedHold.id, "consumed");

  return {
    bookingId: persistedBooking.id,
    slotStart: persistedBooking.slotStart.toISO(),
    slotEnd: persistedBooking.slotEnd.toISO(),
  };
}

export async function cancelBookingAction(bookingId: string) {
  const booking = await bookingRepo.findBooking(bookingId);
  if (!booking) return { error: "Booking not found" };

  const cancelled = cancelBookingLogic(booking);
  await bookingRepo.updateBookingStatus(bookingId, "cancelled");

  return { success: true };
}
