import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import { takeOverReview } from "@/lib/reviews";
import { readReviewId, workflowResponse } from "@/lib/workflow-http";

type Context = { params: Promise<{ id: string }> };

const takeOverSchema = z.object({
  // Who the caller saw holding the claim, so a request that has changed
  // hands in the meantime is not taken from the wrong person.
  fromReviewerId: z.uuid("Say whose claim to take over."),
});

/** Take over a request another reviewer has claimed. Compliance only. */
export async function POST(request: Request, { params }: Context) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;

  const id = await readReviewId(params);
  if (!id) return jsonError(404, "Review request not found.");

  const { data, error } = await parseJsonBody(request, takeOverSchema);
  if (error) return error;

  return workflowResponse(await takeOverReview(user, id, data.fromReviewerId));
}
