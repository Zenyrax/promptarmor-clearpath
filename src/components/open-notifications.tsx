import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { NotificationButton } from "@/components/notification-button";
import { requireUser } from "@/lib/auth";
import { listOpenNotifications } from "@/lib/notifications";

const SHOWN = 3;

/**
 * The signed-in user's unacknowledged notifications, shown at the top of
 * every page until they dismiss them. Reads the session, so render it inside
 * <Suspense>.
 */
export async function OpenNotifications() {
  const user = await requireUser();
  const open = await listOpenNotifications(user);
  if (open.length === 0) return null;

  return (
    <section aria-label="Notifications" className="mb-6 space-y-2">
      {open.slice(0, SHOWN).map((notification) => (
        <div
          key={notification.id}
          className="flex items-start justify-between gap-4 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3"
        >
          <div className="min-w-0 text-sm">
            <p className="font-semibold text-brand-900">
              {notification.heading}
            </p>
            <p className="mt-0.5 text-zinc-700 wrap-anywhere">
              {notification.body}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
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
          </div>
          <NotificationButton
            id={notification.id}
            status="acknowledged"
            label="Dismiss"
            pendingLabel="Dismissing…"
            describedBy={notification.heading}
          />
        </div>
      ))}
      {open.length > SHOWN && (
        <p className="text-sm text-zinc-600">
          {open.length - SHOWN} more unread. Open the bell at the top right to
          see them all.
        </p>
      )}
    </section>
  );
}
