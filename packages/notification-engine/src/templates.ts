import type { BookingNotificationData, EmailContent } from './types';

export function renderConfirmation(data: BookingNotificationData, role: 'host' | 'guest'): EmailContent {
  const name = role === 'host' ? (data.hostName ?? 'Host') : (data.guestName ?? 'Guest');
  return {
    subject: `Confirmed: ${data.eventName} on ${data.formattedDate}`,
    html: `<p>Hi ${name},</p><p>Your meeting <strong>${data.eventName}</strong> is confirmed:</p><p><strong>Date:</strong> ${data.formattedDate}<br><strong>Time:</strong> ${data.formattedTime}</p>`,
    text: `Hi ${name},\n\nYour meeting "${data.eventName}" is confirmed:\n\nDate: ${data.formattedDate}\nTime: ${data.formattedTime}`,
  };
}

export function renderCancellation(data: BookingNotificationData, role: 'host' | 'guest'): EmailContent {
  const name = role === 'host' ? (data.hostName ?? 'Host') : (data.guestName ?? 'Guest');
  return {
    subject: `Cancelled: ${data.eventName}`,
    html: `<p>Hi ${name},</p><p>The meeting <strong>${data.eventName}</strong> scheduled for ${data.formattedDate} at ${data.formattedTime} has been cancelled.</p>`,
    text: `Hi ${name},\n\nThe meeting "${data.eventName}" scheduled for ${data.formattedDate} at ${data.formattedTime} has been cancelled.`,
  };
}

export function renderReminder24h(data: BookingNotificationData, role: 'host' | 'guest'): EmailContent {
  const name = role === 'host' ? (data.hostName ?? 'Host') : (data.guestName ?? 'Guest');
  return {
    subject: `Reminder: ${data.eventName} tomorrow`,
    html: `<p>Hi ${name},</p><p>Reminder: <strong>${data.eventName}</strong> is tomorrow:</p><p><strong>Date:</strong> ${data.formattedDate}<br><strong>Time:</strong> ${data.formattedTime}</p>`,
    text: `Hi ${name},\n\nReminder: "${data.eventName}" is tomorrow:\n\nDate: ${data.formattedDate}\nTime: ${data.formattedTime}`,
  };
}

export function renderReminder1h(data: BookingNotificationData, role: 'host' | 'guest'): EmailContent {
  const name = role === 'host' ? (data.hostName ?? 'Host') : (data.guestName ?? 'Guest');
  return {
    subject: `Starting soon: ${data.eventName}`,
    html: `<p>Hi ${name},</p><p><strong>${data.eventName}</strong> starts in 1 hour:</p><p><strong>Time:</strong> ${data.formattedTime}</p>`,
    text: `Hi ${name},\n\n"${data.eventName}" starts in 1 hour at ${data.formattedTime}.`,
  };
}
