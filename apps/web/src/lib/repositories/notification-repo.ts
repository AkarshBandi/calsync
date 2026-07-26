import { DateTime } from "luxon";
import { eq, and, lte, sql } from "drizzle-orm";
import type { NotificationRepository, Notification, NotificationType, NotificationStatus } from "@calsync/notification-engine";
import { Db } from "@/db";
import { notifications } from "@/db/schema";

export function createNotificationRepository(db: Db): NotificationRepository {
  return {
    async insert(n) {
      const row = await db
        .insert(notifications)
        .values({
          bookingId: n.bookingId,
          type: n.type,
          recipientEmail: n.recipientEmail,
          recipientName: n.recipientName ?? null,
          status: n.status,
          scheduledAt: n.scheduledAt?.toJSDate() ?? null,
          sentAt: null,
          errorMessage: null,
        })
        .returning({ id: notifications.id });
      return row[0].id;
    },

    async markSent(id) {
      await db
        .update(notifications)
        .set({ status: "sent", sentAt: new Date() })
        .where(eq(notifications.id, id));
    },

    async markFailed(id, error) {
      await db
        .update(notifications)
        .set({ status: "failed", errorMessage: error })
        .where(eq(notifications.id, id));
    },

    async cancelPendingForBooking(bookingId) {
      const result = await db
        .update(notifications)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(notifications.bookingId, bookingId),
            eq(notifications.status, "pending")
          )
        )
        .returning({ id: notifications.id });
      return result.length;
    },

    async getDueReminders(now, limit) {
      const query = sql`
        SELECT * FROM "notification"
        WHERE status = 'pending'
          AND type IN ('reminder_24h', 'reminder_1h')
          AND scheduled_at <= ${now.toJSDate()}
        ORDER BY scheduled_at ASC
        LIMIT ${limit ?? 50}
        FOR UPDATE SKIP LOCKED
      `;
      const rows = await db.execute(query) as unknown as {
        rows: (typeof notifications.$inferSelect)[];
      };
      const result: Notification[] = (rows.rows || rows).map((r: any) => ({
        id: r.id,
        bookingId: r.booking_id,
        type: r.type as NotificationType,
        recipientEmail: r.recipient_email,
        recipientName: r.recipient_name ?? undefined,
        status: r.status as NotificationStatus,
        scheduledAt: r.scheduled_at
          ? DateTime.fromISO(typeof r.scheduled_at === 'string' ? r.scheduled_at : r.scheduled_at.toISOString(), { zone: "utc" })
          : undefined,
        sentAt: r.sent_at
          ? DateTime.fromISO(typeof r.sent_at === 'string' ? r.sent_at : r.sent_at.toISOString(), { zone: "utc" })
          : undefined,
        errorMessage: r.error_message ?? undefined,
        createdAt: DateTime.fromISO(typeof r.created_at === 'string' ? r.created_at : r.created_at.toISOString(), { zone: "utc" }),
      }));
      return result;
    },
  };
}
