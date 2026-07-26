import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { dispatchReminders } from '../dispatcher';
import type { Notification, NotificationRepository, EmailSender, EmailResult } from '../types';

function utc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'UTC' });
}

function createMocks() {
  const notifications: Notification[] = [];
  const sentEmails: string[] = [];

  const repo: NotificationRepository = {
    async insert(n) { const id = `n-${notifications.length + 1}`; notifications.push({ ...n, id, createdAt: DateTime.utc() } as Notification); return id; },
    async markSent(id) { const n = notifications.find(x => x.id === id); if (n) { n.status = 'sent'; n.sentAt = DateTime.utc(); } },
    async markFailed(id, error) { const n = notifications.find(x => x.id === id); if (n) { n.status = 'failed'; n.errorMessage = error; } },
    async cancelPendingForBooking() { return 0; },
    async getDueReminders(now) { return notifications.filter(n => n.status === 'pending' && n.scheduledAt && n.scheduledAt <= now); },
  };

  const emailSender: EmailSender = {
    async send(to, subject, html, text) {
      sentEmails.push(to);
      return { ok: true };
    },
  };

  return { repo, emailSender, sentEmails, notifications };
}

describe('dispatchReminders', () => {
  it('sends due reminders and marks as sent', async () => {
    const { repo, emailSender, sentEmails, notifications } = createMocks();
    const now = utc('2024-01-16T10:00:00');

    await repo.insert({
      bookingId: 'b-1', type: 'reminder_24h', recipientEmail: 'a@x.com', recipientName: 'Alice',
      status: 'pending', scheduledAt: utc('2024-01-16T09:55:00'), sentAt: undefined, errorMessage: undefined,
    });
    await repo.insert({
      bookingId: 'b-1', type: 'reminder_1h', recipientEmail: 'b@x.com', recipientName: 'Bob',
      status: 'pending', scheduledAt: utc('2024-01-16T09:58:00'), sentAt: undefined, errorMessage: undefined,
    });

    const count = await dispatchReminders(repo, emailSender, now);
    expect(count).toBe(2);
    expect(sentEmails).toHaveLength(2);
    expect(notifications.filter(n => n.status === 'sent')).toHaveLength(2);
  });

  it('does not send future reminders', async () => {
    const { repo, emailSender, sentEmails } = createMocks();
    const now = utc('2024-01-16T10:00:00');

    await repo.insert({
      bookingId: 'b-1', type: 'reminder_24h', recipientEmail: 'a@x.com', recipientName: undefined,
      status: 'pending', scheduledAt: utc('2024-01-16T11:00:00'), sentAt: undefined, errorMessage: undefined,
    });

    const count = await dispatchReminders(repo, emailSender, now);
    expect(count).toBe(0);
    expect(sentEmails).toHaveLength(0);
  });

  it('marks as failed when email send fails', async () => {
    const { notifications } = createMocks();
    const emailSender: EmailSender = { async send() { return { ok: false, error: 'API error' }; } };
    const repo: NotificationRepository = {
      async insert(n) { const id = `n-${notifications.length + 1}`; notifications.push({ ...n, id, createdAt: DateTime.utc() } as Notification); return id; },
      async markSent(id) { const n = notifications.find(x => x.id === id); if (n) n.status = 'sent'; },
      async markFailed(id, error) { const n = notifications.find(x => x.id === id); if (n) { n.status = 'failed'; n.errorMessage = error; } },
      async cancelPendingForBooking() { return 0; },
      async getDueReminders(now) { return notifications.filter(n => n.status === 'pending' && n.scheduledAt && n.scheduledAt <= now); },
    };

    await repo.insert({
      bookingId: 'b-1', type: 'reminder_1h', recipientEmail: 'a@x.com', recipientName: undefined,
      status: 'pending', scheduledAt: utc('2024-01-16T09:00:00'), sentAt: undefined, errorMessage: undefined,
    });

    const count = await dispatchReminders(repo, emailSender, utc('2024-01-16T10:00:00'));
    expect(count).toBe(0);
    expect(notifications.filter(n => n.status === 'failed')).toHaveLength(1);
    expect(notifications[0].errorMessage).toBe('API error');
  });

  it('handles empty queues', async () => {
    const { repo, emailSender, sentEmails } = createMocks();
    const count = await dispatchReminders(repo, emailSender, utc('2024-01-16T10:00:00'));
    expect(count).toBe(0);
    expect(sentEmails).toEqual([]);
  });
});
