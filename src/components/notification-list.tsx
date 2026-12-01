import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { NotificationButton } from "@/components/notification-button";
import type { NotificationItem } from "@/lib/notifications";

/** The contents of the bell's panel: everything the user has not deleted. */
export function NotificationList({
  notifications,
}: {
  notifications: NotificationItem[];
}) {
  return (
    <>
      <p className="border-b border-zinc-100 px-4 py-3 text-sm font-semibold">
        Notifications
      </p>
      {notifications.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-zinc-500">
          You have no notifications.
        </p>
      ) : (
        <ul className="max-h-[min(28rem,70vh)] divide-y divide-zinc-100 overflow-y-auto">
          {notifications.map((notification) => {
            const unread = notification.status === "open";
            return (
              <li key={notification.id} className="px-4 py-3 text-sm">
                <p className="flex items-start gap-2">
                  {unread && (
                    <span
                      aria-hidden="true"
                      className="mt-1.5 size-2 shrink-0 rounded-full bg-red-500"
                    />
                  )}
                  <span
                    className={
                      unread ? "font-semibold" : "font-medium text-zinc-700"
                    }
                  >
                    {notification.heading}
                    {unread && <span className="sr-only"> (unread)</span>}
                  </span>
                </p>
                <p className="mt-0.5 text-zinc-600 wrap-anywhere">
                  {notification.body}
                </p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <p className="text-xs text-zinc-500">
                    <DateTime date={notification.createdAt} />
                    {notification.reviewRequestId && (
                      <>
                        {" · "}
                        <Link
                          href={`/reviews/${notification.reviewRequestId}`}
                          className="font-medium text-brand-700 underline underline-offset-2"
                        >
                          View request
                        </Link>
                      </>
                    )}
                  </p>
                  <div className="-mr-2 flex items-center gap-1">
                    {unread && (
                      <NotificationButton
                        id={notification.id}
                        status="acknowledged"
                        label="Mark read"
                        pendingLabel="Marking…"
                        describedBy={notification.heading}
                      />
                    )}
                    <NotificationButton
                      id={notification.id}
                      status="deleted"
                      label="Delete"
                      pendingLabel="Deleting…"
                      describedBy={notification.heading}
                      icon="trash"
                    />
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
