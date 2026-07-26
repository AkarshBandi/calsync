import { DateTime } from 'luxon';

export type HoldStatus = 'active' | 'expired' | 'consumed' | 'released';
export type BookingStatus = 'confirmed' | 'cancelled';

export interface Hold {
  id: string;
  slotStart: DateTime;
  slotEnd: DateTime;
  userId: string;
  status: HoldStatus;
  createdAt: DateTime;
  expiresAt: DateTime;
}

export interface Booking {
  id: string;
  slotStart: DateTime;
  slotEnd: DateTime;
  hostId: string;
  guestId: string;
  status: BookingStatus;
  holdToken: string | null;
  paymentIntentId: string | null;
  createdAt: DateTime;
  updatedAt: DateTime;
}

export interface ConflictItem {
  type: 'booking' | 'hold';
  id: string;
}

export interface ConflictResult {
  hasConflict: boolean;
  conflicts: ConflictItem[];
}

export type Result<T, E = string> =
  | { ok: true; value: T }
  | { ok: false; error: E };

export function generateId(): string {
  return crypto.randomUUID();
}
