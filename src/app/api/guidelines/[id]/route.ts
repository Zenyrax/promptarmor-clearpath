import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { MAX_GUIDELINE_LENGTH } from "@/lib/guideline-types";
import { deleteGuideline, updateGuideline } from "@/lib/guidelines";
import { jsonError, parseJsonBody } from "@/lib/http";

type Context = { params: Promise<{ id: string }> };

const updateSchema = z.object({
  text: z
    .string("Write the guideline.")
    .trim()
    .min(1, "Write the guideline.")
    .max(
      MAX_GUIDELINE_LENGTH,
      `A guideline can be at most ${MAX_GUIDELINE_LENGTH} characters.`,
    ),
});

/** Changes a guideline's wording. Compliance only. */
export async function PATCH(request: Request, { params }: Context) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;

  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return jsonError(404, "Guideline not found.");

  const { data, error } = await parseJsonBody(request, updateSchema);
  if (error) return error;

  if (!(await updateGuideline(user, id.data, data.text))) {
    return jsonError(404, "Guideline not found.");
  }
  return new Response(null, { status: 204 });
}

/** Removes a guideline. Compliance only. */
export async function DELETE(_request: Request, { params }: Context) {
  const { user, error } = await authenticateRequest({ role: "compliance" });
  if (error) return error;

  const id = z.uuid().safeParse((await params).id);
  if (!id.success || !(await deleteGuideline(user, id.data))) {
    return jsonError(404, "Guideline not found.");
  }
  return new Response(null, { status: 204 });
}
