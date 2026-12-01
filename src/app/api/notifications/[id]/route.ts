import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import { setNotificationStatus } from "@/lib/notifications";

const updateSchema = z.object({
  status: z.enum(
    ["acknowledged", "deleted"],
    'status must be "acknowledged" or "deleted".',
  ),
});

/** Acknowledges or deletes one of the signed-in user's own notifications. */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, error: authError } = await authenticateRequest();
  if (authError) return authError;

  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return jsonError(404, "Notification not found.");

  const { data, error } = await parseJsonBody(request, updateSchema);
  if (error) return error;

  // Someone else's notification is reported the same as a missing one.
  if (!(await setNotificationStatus(user, id.data, data.status))) {
    return jsonError(404, "Notification not found.");
  }
  return new Response(null, { status: 204 });
}
