import { DateTime } from 'luxon';
import type { NotificationRepository } from './types';

export async function scheduleReminder(
  bookingId: string,
  type: 'reminder_24h' | 'reminder_1h',
  bookingStart: DateTime,
  recipientEmail: string,
  recipientName: string | undefined,
  repo: NotificationRepository,
  now: DateTime
): Promise<string | null> {
  const scheduledAt = type === 'reminder_24h'
    ? bookingStart.minus({ hours: 24 })
    : bookingStart.minus({ hours: 1 });

  if (scheduledAt < now) return null;

  return repo.insert({
    bookingId,
    type,
    recipientEmail,
    recipientName,
    status: 'pending',
    scheduledAt,
    sentAt: undefined,
    errorMessage: undefined,
  });
}

export async function cancelReminders(
  bookingId: string,
  repo: NotificationRepository
): Promise<number> {
  return repo.cancelPendingForBooking(bookingId);
}
