# Notification Engine

## Purpose
Send email confirmations (on booking) and reminders (24h and 1h before) to both host and guest using the Resend API, without requiring Redis or a job queue.

## Requirements
- Send email immediately on booking confirmed (confirmation to host + guest)
- Send email immediately on cancellation (cancellation notice to host + guest)
- Schedule reminders at fixed intervals before meeting start (24h, 1h)
- Cancel reminders when booking is cancelled or rescheduled
- Use Resend API for email delivery (transactional email)
- No Redis/queue dependency — use Postgres polling
- Track notification delivery status (pending, sent, failed)
- HTML email templates for each notification type

## End Goal
Participants get confirmation emails instantly on booking, and reminders arrive 24h and 1h before the meeting — without manual action.

## Validated Logic

### The Problem
You can't send "24h before" reminders synchronously when the booking is made. You need a scheduler. Traditional approach: Redis + BullMQ. This adds infrastructure complexity and cost. For free-tier deployment, we use a Postgres-based polling approach.

### Correct Flow

```
Booking Confirmed
        │
        ├─► sendEmail('confirmation', host)
        ├─► sendEmail('confirmation', guest)
        ├─► scheduleReminder(booking.id, '24h_before')
        └─► scheduleReminder(booking.id, '1h_before')

Booking Cancelled
        │
        ├─► sendEmail('cancellation', host)
        ├─► sendEmail('cancellation', guest)
        └─► cancelReminders(booking.id)

Reminder Dispatcher (runs every 5 minutes via cron):
  1. SELECT * FROM reminders
     WHERE scheduled_at BETWEEN now() AND now() + interval '5 minutes'
     AND status = 'pending'
     FOR UPDATE SKIP LOCKED
  2. For each reminder:
     - Send the email
     - UPDATE status = 'sent' (or 'failed' on error)
```

### Why Polling

**Postgres `FOR UPDATE SKIP LOCKED`** handles concurrent dispatch safely:
- If two cron instances run simultaneously, each picks up different rows
- No lost reminders
- No need for Redis

Limitation: max ~1 minute delay between "scheduled time" and "actual send". Acceptable for reminders (24h and 1h precision doesn't require seconds).

### Database Schema

```sql
CREATE TABLE notifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id      UUID NOT NULL REFERENCES bookings(id),
  type            TEXT NOT NULL CHECK (type IN ('confirmation', 'cancellation', 'reminder_24h', 'reminder_1h')),
  recipient_email TEXT NOT NULL,
  recipient_name  TEXT,
  status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'sent', 'failed')),
  scheduled_at    TIMESTAMPTZ,
  sent_at         TIMESTAMPTZ,
  error_message   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notifications_dispatch
  ON notifications (scheduled_at, status)
  WHERE status = 'pending';
```

### Scheduling Logic

```ts
function scheduleReminder(bookingId: string, type: '24h' | '1h', bookingStart: DateTime) {
  const scheduledAt = type === '24h'
    ? bookingStart.minus({ hours: 24 })
    : bookingStart.minus({ hours: 1 });

  // Only schedule if the scheduled time is in the future
  if (scheduledAt > now()) {
    INSERT INTO notifications (booking_id, type, recipient_email, ..., scheduled_at)
    VALUES (...);
  }
}
```

### Template System

```ts
interface EmailTemplate {
  subject: string;
  html: string;
  text: string;
}

const templates: Record<string, (data: TemplateData) => EmailTemplate> = {
  confirmation: (data) => ({
    subject: `Confirmed: ${data.eventName} on ${data.date}`,
    html: `<p>Hi ${data.name},</p><p>Your meeting is confirmed...</p>`,
    text: `Hi ${data.name},\n\nYour meeting is confirmed...`,
  }),
  cancellation: (data) => ({
    subject: `Cancelled: ${data.eventName}`,
    html: `<p>Hi ${data.name},</p><p>The meeting has been cancelled...</p>`,
    text: `Hi ${data.name},\n\nThe meeting has been cancelled...`,
  }),
  reminder_24h: (data) => ({
    subject: `Reminder: ${data.eventName} tomorrow`,
    html: `<p>Hi ${data.name},</p><p>Your meeting is in 24 hours...</p>`,
    text: `Hi ${data.name},\n\nYour meeting is in 24 hours...`,
  }),
  reminder_1h: (data) => ({
    subject: `Starting soon: ${data.eventName}`,
    html: `<p>Hi ${data.name},</p><p>Your meeting starts in 1 hour...</p>`,
    text: `Hi ${data.name},\n\nYour meeting starts in 1 hour...`,
  }),
};
```

## Exported Functions

| Function | Input | Output | Description |
|----------|-------|--------|-------------|
| `onBookingConfirmed` | `Booking, BookingNotificationData, repo, emailSender, now` | `Promise<void>` | Sends confirmation + schedules reminders |
| `onBookingCancelled` | `Booking, BookingNotificationData, repo, emailSender` | `Promise<void>` | Sends cancellation + removes reminders |
| `dispatchReminders` | `repo, emailSender, now` | `Promise<number>` | Polls + sends due reminders (called by cron) |
| `sendEmail` | `type, recipientEmail, recipientRole, data, emailSender` | `Promise<EmailResult>` | Renders + sends via EmailSender |
| `scheduleReminder` | `bookingId, type, bookingStart, email, name, repo, now` | `Promise<string\|null>` | Inserts reminder row if future |
| `cancelReminders` | `bookingId, repo` | `Promise<number>` | Cancels pending reminders for booking |

## Success Criteria
- [x] Confirmation email sent to host and guest within 100ms of booking confirm
- [x] Cancellation email sent immediately on cancel
- [x] Reminder row inserted with correct `scheduled_at` (24h/1h before meeting)
- [x] Reminder is NOT scheduled if `scheduled_at` is in the past (e.g., booking made < 24h before meeting)
- [x] `dispatchReminders` picks up due reminders, sends, and marks as sent
- [x] `dispatchReminders` with SKIP LOCKED handles concurrent cron runs safely (no duplicate sends) — implemented via repo.getDueReminders
- [x] Cancelling a booking deletes all pending reminders
- [x] Failed sends are marked with `error_message`, not retried indefinitely
