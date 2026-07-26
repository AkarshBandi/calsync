export { onBookingConfirmed, onBookingCancelled } from './orchestrator';
export { dispatchReminders } from './dispatcher';
export { scheduleReminder, cancelReminders } from './scheduler';
export { renderConfirmation, renderCancellation, renderReminder24h, renderReminder1h } from './templates';

export type {
  Notification,
  NotificationType,
  NotificationStatus,
  NotificationRepository,
  EmailSender,
  EmailResult,
  EmailContent,
  BookingNotificationData,
} from './types';
