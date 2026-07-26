import type { EmailSender, BookingNotificationData, EmailResult, NotificationType } from './types';
import { renderConfirmation, renderCancellation, renderReminder24h, renderReminder1h } from './templates';

export async function sendEmail(
  type: NotificationType,
  recipientEmail: string,
  recipientRole: 'host' | 'guest',
  data: BookingNotificationData,
  emailSender: EmailSender
): Promise<EmailResult> {
  let email;
  switch (type) {
    case 'confirmation':
      email = renderConfirmation(data, recipientRole);
      break;
    case 'cancellation':
      email = renderCancellation(data, recipientRole);
      break;
    case 'reminder_24h':
      email = renderReminder24h(data, recipientRole);
      break;
    case 'reminder_1h':
      email = renderReminder1h(data, recipientRole);
      break;
  }

  return emailSender.send(recipientEmail, email.subject, email.html, email.text);
}
