import { DateTime } from 'luxon';
import type { PreferredTimeOfDay, Participant } from './types';

export function scoreTimePreference(
  slotHour: number,
  preferred: PreferredTimeOfDay
): number {
  switch (preferred) {
    case 'morning':
      if (slotHour < 12) return 10;
      if (slotHour < 14) return 10 - ((slotHour - 12) / 2) * 10;
      return 0;
    case 'afternoon':
      if (slotHour >= 12 && slotHour < 17) return 10;
      if (slotHour < 12) return Math.max(0, 10 - (12 - slotHour) * 5);
      return Math.max(0, 10 - (slotHour - 17) * 5);
    case 'evening':
      if (slotHour >= 17) return 10;
      if (slotHour >= 15) return ((slotHour - 15) / 2) * 10;
      return 0;
  }
}

export function scoreTimezoneFairness(
  slot: DateTime,
  participants: Participant[]
): number {
  if (participants.length === 0) return 0;

  let totalScore = 0;
  for (const p of participants) {
    const localHour = slot.setZone(p.timezone).hour + slot.setZone(p.timezone).minute / 60;
    const offset = Math.abs(localHour - 14);
    totalScore += Math.max(0, 5 - offset);
  }
  return totalScore / participants.length;
}

export function getRoundRobinBonus(
  slotHour: number,
  lastMeetingTime?: DateTime | null,
  slotStart?: DateTime
): number {
  if (!lastMeetingTime || !slotStart) return 0;

  const daysSinceLast = slotStart.diff(lastMeetingTime, 'days').days;
  const weeksSinceLast = daysSinceLast / 7;

  if (weeksSinceLast > 2) return 0;

  const lastHour = lastMeetingTime.hour + lastMeetingTime.minute / 60;
  return Math.max(0, 3 - Math.abs(slotHour - lastHour));
}
