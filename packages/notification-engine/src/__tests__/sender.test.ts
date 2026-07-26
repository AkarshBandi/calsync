import { describe, expect, it } from 'vitest';
import { sendEmail } from '../sender';
import type { EmailSender, BookingNotificationData } from '../types';

const data: BookingNotificationData = {
  hostEmail: 'host@example.com',
  guestEmail: 'guest@example.com',
  hostName: 'Alice',
  guestName: 'Bob',
  eventName: 'Sprint Review',
  formattedDate: 'Jan 15, 2024',
  formattedTime: '10:00 AM',
};

describe('sendEmail', () => {
  it('sends confirmation via emailSender', async () => {
    let sentTo = '';
    const sender: EmailSender = { async send(to) { sentTo = to; return { ok: true }; } };
    await sendEmail('confirmation', 'test@x.com', 'host', data, sender);
    expect(sentTo).toBe('test@x.com');
  });

  it('uses the right template per type', async () => {
    let subject = '';
    const sender: EmailSender = { async send(_, s) { subject = s; return { ok: true }; } };

    await sendEmail('cancellation', 'test@x.com', 'host', data, sender);
    expect(subject).toContain('Cancelled');

    await sendEmail('reminder_24h', 'test@x.com', 'guest', data, sender);
    expect(subject).toContain('tomorrow');

    await sendEmail('reminder_1h', 'test@x.com', 'guest', data, sender);
    expect(subject).toContain('Starting soon');
  });

  it('returns error result when email fails', async () => {
    const sender: EmailSender = { async send() { return { ok: false, error: 'API down' }; } };
    const result = await sendEmail('confirmation', 'test@x.com', 'host', data, sender);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe('API down');
    }
  });
});
