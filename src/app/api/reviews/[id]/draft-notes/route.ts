import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import { saveDraftNotes } from "@/lib/reviews";
import { readReviewId, workflowResponse } from "@/lib/workflow-http";

const draftNotesSchema = z.object({
  notes: z.string().max(10_000, "Notes are too long.").default(""),
});

/**
 * Saves the reviewer's unfinished decision notes. Only the reviewer who has
 * claimed the request can, and only they can read them back.
 */
export async function PUT(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;

  const id = await readReviewId(params);
  if (!id) return jsonError(404, "Review request not found.");

  const { data, error } = await parseJsonBody(request, draftNotesSchema);
  if (error) return error;

  return workflowResponse(await saveDraftNotes(user, id, data.notes));
}
