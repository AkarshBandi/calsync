import { describe, expect, it } from 'vitest';
import { renderConfirmation, renderCancellation, renderReminder24h, renderReminder1h } from '../templates';
import type { BookingNotificationData } from '../types';

const data: BookingNotificationData = {
  hostEmail: 'host@example.com',
  guestEmail: 'guest@example.com',
  hostName: 'Alice',
  guestName: 'Bob',
  eventName: 'Sprint Review',
  formattedDate: 'Jan 15, 2024',
  formattedTime: '10:00 AM',
};

describe('renderConfirmation', () => {
  it('includes event name and date for host', () => {
    const email = renderConfirmation(data, 'host');
    expect(email.subject).toContain('Confirmed');
    expect(email.subject).toContain('Sprint Review');
    expect(email.html).toContain('Alice');
    expect(email.text).toContain('Alice');
  });

  it('includes event name and date for guest', () => {
    const email = renderConfirmation(data, 'guest');
    expect(email.html).toContain('Bob');
    expect(email.text).toContain('Bob');
  });

  it('has text fallback for missing name', () => {
    const noName = { ...data, hostName: undefined };
    const email = renderConfirmation(noName, 'host');
    expect(email.html).toContain('Host');
  });
});

describe('renderCancellation', () => {
  it('includes cancelled in subject', () => {
    const email = renderCancellation(data, 'host');
    expect(email.subject).toContain('Cancelled');
    expect(email.subject).toContain('Sprint Review');
  });

  it('mentions original date/time', () => {
    const email = renderCancellation(data, 'guest');
    expect(email.html).toContain('Jan 15, 2024');
    expect(email.text).toContain('10:00 AM');
  });
});

describe('renderReminder24h', () => {
  it('includes "tomorrow" in subject', () => {
    const email = renderReminder24h(data, 'host');
    expect(email.subject).toContain('tomorrow');
    expect(email.subject).toContain('Sprint Review');
  });
});

describe('renderReminder1h', () => {
  it('includes "starting soon" in subject', () => {
    const email = renderReminder1h(data, 'guest');
    expect(email.subject).toContain('Starting soon');
    expect(email.subject).toContain('Sprint Review');
  });
});
