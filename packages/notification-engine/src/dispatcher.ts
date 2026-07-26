import { DateTime } from 'luxon';
import type { NotificationRepository, EmailSender } from './types';
import { renderReminder24h, renderReminder1h } from './templates';

export async function dispatchReminders(
  repo: NotificationRepository,
  emailSender: EmailSender,
  now: DateTime
): Promise<number> {
  const due = await repo.getDueReminders(now);
  let sentCount = 0;

  for (const reminder of due) {
    const templateData = {
      hostEmail: reminder.recipientEmail,
      guestEmail: reminder.recipientEmail,
      eventName: 'Meeting',
      formattedDate: '',
      formattedTime: '',
    };

    const role = 'guest' as const;
    const email = reminder.type === 'reminder_24h'
      ? renderReminder24h(templateData, role)
      : renderReminder1h(templateData, role);

    const result = await emailSender.send(
      reminder.recipientEmail,
      email.subject,
      email.html,
      email.text
    );

    if (result.ok) {
      await repo.markSent(reminder.id);
      sentCount++;
    } else {
      await repo.markFailed(reminder.id, result.error);
    }
  }

  return sentCount;
}
