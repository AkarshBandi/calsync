import { DateTime } from 'luxon';
import type { Booking } from '@calsync/booking-engine';
import type { BookingNotificationData, NotificationRepository, EmailSender } from './types';
import { sendEmail } from './sender';
import { scheduleReminder, cancelReminders } from './scheduler';

export async function onBookingConfirmed(
  booking: Booking,
  data: BookingNotificationData,
  repo: NotificationRepository,
  emailSender: EmailSender,
  now: DateTime
): Promise<void> {
  await sendEmail('confirmation', data.hostEmail, 'host', data, emailSender);
  await sendEmail('confirmation', data.guestEmail, 'guest', data, emailSender);

  await scheduleReminder(booking.id, 'reminder_24h', booking.slotStart, data.hostEmail, data.hostName, repo, now);
  await scheduleReminder(booking.id, 'reminder_24h', booking.slotStart, data.guestEmail, data.guestName, repo, now);
  await scheduleReminder(booking.id, 'reminder_1h', booking.slotStart, data.hostEmail, data.hostName, repo, now);
  await scheduleReminder(booking.id, 'reminder_1h', booking.slotStart, data.guestEmail, data.guestName, repo, now);
}

export async function onBookingCancelled(
  booking: Booking,
  data: BookingNotificationData,
  repo: NotificationRepository,
  emailSender: EmailSender
): Promise<void> {
  await sendEmail('cancellation', data.hostEmail, 'host', data, emailSender);
  await sendEmail('cancellation', data.guestEmail, 'guest', data, emailSender);

  await cancelReminders(booking.id, repo);
}
