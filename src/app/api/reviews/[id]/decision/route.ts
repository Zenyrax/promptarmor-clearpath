import { z } from "zod";
import { CLOSED_REVIEW_STATUSES } from "@/db/schema";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import { decideReview } from "@/lib/reviews";
import { readReviewId, workflowResponse } from "@/lib/workflow-http";

const decisionSchema = z
  .object({
    decision: z.enum(CLOSED_REVIEW_STATUSES, "Choose approve or reject."),
    notes: z.string().trim().max(10_000, "Notes are too long.").default(""),
    // With "approved": approve on condition that the edits listed in the
    // notes are made before publishing, with no further review.
    requiredEdits: z.boolean().default(false),
  })
  .refine((value) => value.decision !== "rejected" || value.notes.length > 0, {
    message: "Add notes explaining why this is rejected.",
    path: ["notes"],
  })
  .refine((value) => !value.requiredEdits || value.decision === "approved", {
    message: "Only an approval can come with required edits.",
    path: ["requiredEdits"],
  })
  .refine((value) => !value.requiredEdits || value.notes.length > 0, {
    message: "List the edits the marketer must make.",
    path: ["notes"],
  });

/**
 * Approve (optionally with required edits) or reject a request. Only the
 * reviewer who claimed it can.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;

  const id = await readReviewId(params);
  if (!id) return jsonError(404, "Review request not found.");

  const { data, error } = await parseJsonBody(request, decisionSchema);
  if (error) return error;

  return workflowResponse(
    await decideReview(user, id, data.decision, data.notes, data.requiredEdits),
  );
}
