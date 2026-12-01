import "server-only";
import { z } from "zod";
import { jsonError } from "./http";
import type { WorkflowResult } from "./reviews";

/** The request id from the URL, or null if it is not a UUID. */
export async function readReviewId(params: Promise<{ id: string }>) {
  const id = z.uuid().safeParse((await params).id);
  return id.success ? id.data : null;
}

/** 204 on success, 404 if the request is gone, 409 if its state has moved on. */
export function workflowResponse(result: WorkflowResult) {
  if (result.ok) return new Response(null, { status: 204 });
  return jsonError(result.reason === "not_found" ? 404 : 409, result.message);
}
