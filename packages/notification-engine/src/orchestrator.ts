import { DateTime } from 'luxon';
import type { Booking } from '@calsync/booking-engine';
import type { BookingNotificationData, NotificationRepository, EmailSender } from './types';
import { renderConfirmation, renderCancellation } from './templates';
import { scheduleReminder, cancelReminders } from './scheduler';

export async function onBookingConfirmed(
  booking: Booking,
  data: BookingNotificationData,
  repo: NotificationRepository,
  emailSender: EmailSender,
  now: DateTime
): Promise<void> {
  const hostEmail = renderConfirmation(data, 'host');
  const guestEmail_content = renderConfirmation(data, 'guest');

  await emailSender.send(data.hostEmail, hostEmail.subject, hostEmail.html, hostEmail.text);
  await emailSender.send(data.guestEmail, guestEmail_content.subject, guestEmail_content.html, guestEmail_content.text);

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
  const hostEmail = renderCancellation(data, 'host');
  const guestEmail = renderCancellation(data, 'guest');

  await emailSender.send(data.hostEmail, hostEmail.subject, hostEmail.html, hostEmail.text);
  await emailSender.send(data.guestEmail, guestEmail.subject, guestEmail.html, guestEmail.text);

  await cancelReminders(booking.id, repo);
}
