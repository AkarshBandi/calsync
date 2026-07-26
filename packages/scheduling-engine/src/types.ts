import { DateTime } from 'luxon';

export type PreferredTimeOfDay = 'morning' | 'afternoon' | 'evening';

export interface Participant {
  userId: string;
  timezone: string;
  preferredTimeOfDay: PreferredTimeOfDay;
  weight: number;
}

export interface SchedulingContext {
  participants: Participant[];
  durationMinutes: number;
  bufferBeforeMinutes: number;
  bufferAfterMinutes: number;
  minNoticeMinutes: number;
  maxLookaheadDays: number;
  recurringEventId?: string;
  lastMeetingTime?: DateTime;
}

export interface ScoreBreakdown {
  timePreference: number;
  timezoneFairness: number;
  roundRobin: number;
}

export interface SlotScore {
  start: DateTime;
  end: DateTime;
  score: number;
  breakdown: ScoreBreakdown;
}
