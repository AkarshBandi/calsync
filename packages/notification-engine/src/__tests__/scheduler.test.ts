import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { scheduleReminder, cancelReminders } from '../scheduler';
import type { NotificationRepository, Notification } from '../types';

function createMockRepo(): NotificationRepository & { notifications: Notification[] } {
  let idCounter = 0;
  const ids: string[] = [];
  const notifications: Notification[] = [];

  return {
    notifications,
    async insert(n) {
      const id = `notif-${++idCounter}`;
      ids.push(id);
      notifications.push({ ...n, id, createdAt: DateTime.utc() } as Notification);
      return id;
    },
    async markSent(id) {
      const n = notifications.find(x => x.id === id);
      if (n) { n.status = 'sent'; n.sentAt = DateTime.utc(); }
    },
    async markFailed(id, error) {
      const n = notifications.find(x => x.id === id);
      if (n) { n.status = 'failed'; n.errorMessage = error; }
    },
    async cancelPendingForBooking(bookingId) {
      let count = 0;
      for (const n of notifications) {
        if (n.bookingId === bookingId && n.status === 'pending') {
          n.status = 'cancelled';
          count++;
        }
      }
      return count;
    },
    async getDueReminders(now, limit) {
      return notifications.filter(
        n => n.status === 'pending' && n.scheduledAt && n.scheduledAt <= now
      );
    },
  };
}

function utc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'UTC' });
}

describe('scheduleReminder', () => {
  it('schedules 24h reminder when bookingStart is > 24h away', async () => {
    const repo = createMockRepo();
    const now = utc('2024-01-15T10:00:00');
    const bookingStart = utc('2024-01-16T10:00:00'); // 24h later

    const id = await scheduleReminder('b-1', 'reminder_24h', bookingStart, 'a@x.com', 'Alice', repo, now);
    expect(id).not.toBeNull();
    expect(repo.notifications).toHaveLength(1);
    expect(repo.notifications[0].type).toBe('reminder_24h');
    expect(repo.notifications[0].scheduledAt!.toISO()).toBe('2024-01-15T10:00:00.000Z');
  });

  it('schedules 1h reminder when bookingStart is > 1h away', async () => {
    const repo = createMockRepo();
    const now = utc('2024-01-15T10:00:00');
    const bookingStart = utc('2024-01-15T12:00:00'); // 2h later

    const id = await scheduleReminder('b-1', 'reminder_1h', bookingStart, 'a@x.com', undefined, repo, now);
    expect(id).not.toBeNull();
    expect(repo.notifications[0].type).toBe('reminder_1h');
    expect(repo.notifications[0].scheduledAt!.toISO()).toBe('2024-01-15T11:00:00.000Z');
  });

  it('returns null when scheduled time is in the past', async () => {
    const repo = createMockRepo();
    const now = utc('2024-01-15T10:00:00');
    const bookingStart = utc('2024-01-15T10:30:00'); // 30min away, 1h reminder would be 9:30

    const id = await scheduleReminder('b-1', 'reminder_1h', bookingStart, 'a@x.com', undefined, repo, now);
    expect(id).toBeNull();
    expect(repo.notifications).toHaveLength(0);
  });

  it('returns null when booking is already past', async () => {
    const repo = createMockRepo();
    const now = utc('2024-01-15T10:00:00');
    const bookingStart = utc('2024-01-14T10:00:00'); // yesterday

    const id24 = await scheduleReminder('b-1', 'reminder_24h', bookingStart, 'a@x.com', undefined, repo, now);
    const id1 = await scheduleReminder('b-1', 'reminder_1h', bookingStart, 'a@x.com', undefined, repo, now);
    expect(id24).toBeNull();
    expect(id1).toBeNull();
  });
});

describe('cancelReminders', () => {
  it('cancels all pending reminders for a booking', async () => {
    const repo = createMockRepo();
    const now = utc('2024-01-15T10:00:00');
    const future = utc('2024-01-16T10:00:00');

    await scheduleReminder('b-1', 'reminder_24h', future, 'a@x.com', undefined, repo, now);
    await scheduleReminder('b-1', 'reminder_1h', future, 'a@x.com', undefined, repo, now);
    await scheduleReminder('b-2', 'reminder_24h', future, 'b@x.com', undefined, repo, now);

    const count = await cancelReminders('b-1', repo);
    expect(count).toBe(2);
    expect(repo.notifications.filter(n => n.status === 'cancelled')).toHaveLength(2);
    expect(repo.notifications.filter(n => n.bookingId === 'b-2')[0].status).toBe('pending');
  });

  it('returns 0 when no pending reminders exist', async () => {
    const repo = createMockRepo();
    const count = await cancelReminders('b-1', repo);
    expect(count).toBe(0);
  });
});
