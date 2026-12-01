import "server-only";
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { notifications, type NotificationStatus } from "@/db/schema";
import type { CurrentUser } from "./auth";

// A notification belongs to one user. Every function here is scoped to the
// signed-in user's own notifications; nobody can read or change another's.

type Executor = Pick<typeof db, "insert">;

/** Adds a notification. Pass a transaction to make it part of a larger change. */
export async function createNotification(
  executor: Executor,
  input: {
    userId: string;
    heading: string;
    body: string;
    reviewRequestId?: string;
  },
) {
  await executor.insert(notifications).values(input);
}

const columns = {
  id: notifications.id,
  heading: notifications.heading,
  body: notifications.body,
  status: notifications.status,
  reviewRequestId: notifications.reviewRequestId,
  createdAt: notifications.createdAt,
};

/** The user's open notifications, newest first: what shows at the top of the screen. */
export async function listOpenNotifications(user: CurrentUser) {
  return db
    .select(columns)
    .from(notifications)
    .where(
      and(eq(notifications.userId, user.id), eq(notifications.status, "open")),
    )
    .orderBy(desc(notifications.createdAt));
}

/** Everything the user has not deleted, newest first. */
export async function listNotifications(user: CurrentUser) {
  return db
    .select(columns)
    .from(notifications)
    .where(
      and(
        eq(notifications.userId, user.id),
        ne(notifications.status, "deleted"),
      ),
    )
    .orderBy(desc(notifications.createdAt));
}

export type NotificationItem = Awaited<
  ReturnType<typeof listNotifications>
>[number];

/**
 * Acknowledges or deletes one of the user's own notifications. Returns false
 * if it is not theirs, does not exist, or was already deleted. A deleted
 * notification stays deleted, and an acknowledged one cannot be reopened.
 */
export async function setNotificationStatus(
  user: CurrentUser,
  id: string,
  status: Exclude<NotificationStatus, "open">,
) {
  const updated = await db
    .update(notifications)
    .set({ status })
    .where(
      and(
        eq(notifications.id, id),
        eq(notifications.userId, user.id),
        ne(notifications.status, "deleted"),
      ),
    )
    .returning({ id: notifications.id });
  return updated.length > 0;
}
