import { DateTime } from 'luxon';
import type { Hold } from './types';

export function cleanupExpiredHolds(holds: Hold[], now: DateTime): Hold[] {
  return holds.filter(h => h.status === 'active' && h.expiresAt <= now);
}

export function markAsExpired(hold: Hold): Hold {
  return { ...hold, status: 'expired' };
}
