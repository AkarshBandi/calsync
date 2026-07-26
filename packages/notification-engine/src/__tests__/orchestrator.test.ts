import { describe, expect, it } from 'vitest';
import { DateTime } from 'luxon';
import { onBookingConfirmed, onBookingCancelled } from '../orchestrator';
import type { Booking } from '@calsync/booking-engine';
import type { BookingNotificationData, NotificationRepository, EmailSender, Notification } from '../types';

function utc(iso: string): DateTime {
  return DateTime.fromISO(iso, { zone: 'UTC' });
}

function makeBooking(): Booking {
  return {
    id: 'b-1',
    slotStart: utc('2024-01-16T15:00:00'),
    slotEnd: utc('2024-01-16T16:00:00'),
    hostId: 'host-1',
    guestId: 'guest-1',
    status: 'confirmed',
    holdToken: 'hold-1',
    paymentIntentId: null,
    createdAt: utc('2024-01-15T10:00:00'),
    updatedAt: utc('2024-01-15T10:00:00'),
  };
}

function makeData(): BookingNotificationData {
  return {
    hostEmail: 'host@example.com',
    guestEmail: 'guest@example.com',
    hostName: 'Alice',
    guestName: 'Bob',
    eventName: 'Sprint Review',
    formattedDate: 'Jan 16, 2024',
    formattedTime: '3:00 PM',
  };
}

function createMocks() {
  const notifications: Notification[] = [];
  const sentEmails: string[] = [];

  const repo: NotificationRepository = {
    async insert(n) { const id = `n-${notifications.length + 1}`; notifications.push({ ...n, id, createdAt: DateTime.utc() } as Notification); return id; },
    async markSent() {},
    async markFailed() {},
    async cancelPendingForBooking(bId) {
      let count = 0;
      for (const n of notifications) {
        if (n.bookingId === bId && n.status === 'pending') {
          n.status = 'cancelled'; count++;
        }
      }
      return count;
    },
    async getDueReminders() { return []; },
  };

  const emailSender: EmailSender = {
    async send(to) { sentEmails.push(to); return { ok: true }; },
  };

  return { repo, emailSender, sentEmails, notifications };
}

describe('onBookingConfirmed', () => {
  it('sends confirmation emails to host and guest', async () => {
    const { repo, emailSender, sentEmails } = createMocks();
    await onBookingConfirmed(makeBooking(), makeData(), repo, emailSender, utc('2024-01-15T10:00:00'));
    expect(sentEmails).toContain('host@example.com');
    expect(sentEmails).toContain('guest@example.com');
  });

  it('schedules 4 reminders (24h + 1h for host and guest)', async () => {
    const { repo, emailSender, notifications } = createMocks();
    await onBookingConfirmed(makeBooking(), makeData(), repo, emailSender, utc('2024-01-15T10:00:00'));
    const pending = notifications.filter(n => n.status === 'pending');
    expect(pending).toHaveLength(4);
    expect(pending.filter(n => n.type === 'reminder_24h')).toHaveLength(2);
    expect(pending.filter(n => n.type === 'reminder_1h')).toHaveLength(2);
  });

  it('skips reminders scheduled in the past', async () => {
    const { repo, emailSender, notifications } = createMocks();
    const booking = makeBooking();
    // booking is at 15:00 UTC Jan 16, now is Jan 16 14:30 UTC
    // 24h reminder would be Jan 15 15:00 (past), 1h reminder Jan 16 14:00 (past)
    await onBookingConfirmed(booking, makeData(), repo, emailSender, utc('2024-01-16T14:30:00'));
    const pending = notifications.filter(n => n.status === 'pending');
    expect(pending).toHaveLength(0);
  });
});

describe('onBookingCancelled', () => {
  it('sends cancellation emails to host and guest', async () => {
    const { repo, emailSender, sentEmails } = createMocks();
    await onBookingCancelled(makeBooking(), makeData(), repo, emailSender);
    expect(sentEmails).toContain('host@example.com');
    expect(sentEmails).toContain('guest@example.com');
  });

  it('cancels pending reminders for the booking', async () => {
    const { repo, emailSender, sentEmails, notifications } = createMocks();
    const booking = makeBooking();
    const data = makeData();
    const now = utc('2024-01-15T10:00:00');

    await onBookingConfirmed(booking, data, repo, emailSender, now);

    // Now cancel
    sentEmails.length = 0;
    await onBookingCancelled(booking, data, repo, emailSender);

    const cancelled = notifications.filter(n => n.status === 'cancelled');
    expect(cancelled).toHaveLength(4);
  });
});
