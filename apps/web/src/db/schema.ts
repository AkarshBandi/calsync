import {
  pgTable,
  uuid,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const users = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const accounts = pgTable("account", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  expiresAt: timestamp("expires_at", { withTimezone: true }),
  password: text("password"),
});

export const sessions = pgTable("session", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const verifications = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const availabilitySchedules = pgTable("availability_schedule", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull().default("Default"),
  timezone: text("timezone").notNull(),
  weekMask: jsonb("week_mask").notNull(),
  bufferBefore: integer("buffer_before").notNull().default(0),
  bufferAfter: integer("buffer_after").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("idx_availability_user").on(table.userId),
]);

export const dateOverrides = pgTable("date_override", {
  id: uuid("id").defaultRandom().primaryKey(),
  scheduleId: uuid("schedule_id").notNull().references(() => availabilitySchedules.id, {
    onDelete: "cascade",
  }),
  date: text("date").notNull(),
  weekMask: jsonb("week_mask"),
}, (table) => [
  index("idx_date_override_schedule").on(table.scheduleId),
]);

export const holds = pgTable("hold", {
  id: uuid("id").defaultRandom().primaryKey(),
  slotStart: timestamp("slot_start", { withTimezone: true }).notNull(),
  slotEnd: timestamp("slot_end", { withTimezone: true }).notNull(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  bookingId: uuid("booking_id"),
  status: text("status", { enum: ["active", "expired", "consumed", "released"] }).notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
}, (table) => [
  index("idx_hold_user").on(table.userId),
  index("idx_hold_status").on(table.status),
]);

export const bookings = pgTable("booking", {
  id: uuid("id").defaultRandom().primaryKey(),
  slotStart: timestamp("slot_start", { withTimezone: true }).notNull(),
  slotEnd: timestamp("slot_end", { withTimezone: true }).notNull(),
  hostId: text("host_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  guestId: text("guest_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["confirmed", "cancelled"] }).notNull().default("confirmed"),
  holdToken: text("hold_token"),
  paymentIntentId: text("payment_intent_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("idx_booking_host").on(table.hostId),
  index("idx_booking_guest").on(table.guestId),
  index("idx_booking_status").on(table.status),
]);

export const calendarSyncStates = pgTable("calendar_sync_state", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider", { enum: ["google", "microsoft", "ical"] }).notNull(),
  syncToken: text("sync_token"),
  deltaLink: text("delta_link"),
  icalUrl: text("ical_url"),
  lastSynced: timestamp("last_synced", { withTimezone: true }).notNull(),
}, (table) => [
  uniqueIndex("idx_sync_state_user_provider").on(table.userId, table.provider),
]);

export const busyEvents = pgTable("busy_event", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  provider: text("provider", { enum: ["google", "microsoft", "ical"] }).notNull(),
  externalId: text("external_id").notNull(),
  originalStart: timestamp("original_start", { withTimezone: true }),
  summary: text("summary"),
  busy: boolean("busy").notNull().default(true),
  start: timestamp("start", { withTimezone: true }).notNull(),
  end: timestamp("end", { withTimezone: true }).notNull(),
  isRecurring: boolean("is_recurring").notNull().default(false),
  rrule: text("rrule"),
  lastModified: timestamp("last_modified", { withTimezone: true }),
}, (table) => [
  index("idx_busy_event_user").on(table.userId),
  index("idx_busy_event_provider").on(table.provider),
  uniqueIndex("idx_busy_event_external").on(table.externalId, table.originalStart),
]);

export const notifications = pgTable("notification", {
  id: uuid("id").defaultRandom().primaryKey(),
  bookingId: uuid("booking_id").notNull().references(() => bookings.id, { onDelete: "cascade" }),
  type: text("type", {
    enum: ["confirmation", "cancellation", "reminder_24h", "reminder_1h"],
  }).notNull(),
  recipientEmail: text("recipient_email").notNull(),
  recipientName: text("recipient_name"),
  status: text("status", {
    enum: ["pending", "sent", "failed", "cancelled"],
  }).notNull().default("pending"),
  scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  errorMessage: text("error_message"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index("idx_notification_booking").on(table.bookingId),
  index("idx_notification_status").on(table.status),
  index("idx_notification_scheduled").on(table.scheduledAt),
]);
