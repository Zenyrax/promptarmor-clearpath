import { authenticateRequest } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { returnToDraft } from "@/lib/reviews";
import { readReviewId, workflowResponse } from "@/lib/workflow-http";

/**
 * Takes a submitted request back to draft so reviewers no longer see it.
 * Only the marketer who submitted it can, and only before anyone claims it.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, error } = await authenticateRequest({ role: "marketer" });
  if (error) return error;

  const id = await readReviewId(params);
  if (!id) return jsonError(404, "Review request not found.");

  return workflowResponse(await returnToDraft(user, id));
}
