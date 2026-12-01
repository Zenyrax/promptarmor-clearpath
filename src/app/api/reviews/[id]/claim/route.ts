import { authenticateRequest } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { claimReview, releaseReview } from "@/lib/reviews";
import { readReviewId, workflowResponse } from "@/lib/workflow-http";

type Context = { params: Promise<{ id: string }> };

/** Claim a pending request so no other reviewer can work on it. */
export async function POST(_request: Request, { params }: Context) {
  const { user, error } = await authenticateRequest({ role: "compliance" });
  if (error) return error;

  const id = await readReviewId(params);
  if (!id) return jsonError(404, "Review request not found.");

  return workflowResponse(await claimReview(user, id));
}

/** Release your own claim, returning the request to the queue. */
export async function DELETE(_request: Request, { params }: Context) {
  const { user, error } = await authenticateRequest({ role: "compliance" });
  if (error) return error;

  const id = await readReviewId(params);
  if (!id) return jsonError(404, "Review request not found.");

  return workflowResponse(await releaseReview(user, id));
}
