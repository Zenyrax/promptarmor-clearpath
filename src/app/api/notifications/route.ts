import { authenticateRequest } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import {
  listNotifications,
  listOpenNotifications,
} from "@/lib/notifications";

/**
 * The signed-in user's own notifications, newest first. `?status=open` gives
 * only the ones not yet acknowledged; the default also includes acknowledged
 * ones. Deleted notifications are never returned.
 */
export async function GET(request: Request) {
  const { user, error } = await authenticateRequest();
  if (error) return error;

  const status = new URL(request.url).searchParams.get("status");
  if (status !== null && status !== "open") {
    return jsonError(400, 'status can only be "open".');
  }

  return Response.json({
    notifications:
      status === "open"
        ? await listOpenNotifications(user)
        : await listNotifications(user),
  });
}
