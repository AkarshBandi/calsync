import { DateTime } from 'luxon';

export type NotificationType = 'confirmation' | 'cancellation' | 'reminder_24h' | 'reminder_1h';
export type NotificationStatus = 'pending' | 'sent' | 'failed' | 'cancelled';

export interface Notification {
  id: string;
  bookingId: string;
  type: NotificationType;
  recipientEmail: string;
  recipientName?: string;
  status: NotificationStatus;
  scheduledAt?: DateTime;
  sentAt?: DateTime;
  errorMessage?: string;
  createdAt: DateTime;
}

export interface BookingNotificationData {
  hostEmail: string;
  guestEmail: string;
  hostName?: string;
  guestName?: string;
  eventName: string;
  formattedDate: string;
  formattedTime: string;
  location?: string;
}

export interface NotificationRepository {
  insert(notification: Omit<Notification, 'id' | 'createdAt'>): Promise<string>;
  markSent(id: string): Promise<void>;
  markFailed(id: string, error: string): Promise<void>;
  cancelPendingForBooking(bookingId: string): Promise<number>;
  getDueReminders(now: DateTime, limit?: number): Promise<Notification[]>;
}

export type EmailResult =
  | { ok: true }
  | { ok: false; error: string };

export interface EmailSender {
  send(to: string, subject: string, html: string, text: string): Promise<EmailResult>;
}

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}
