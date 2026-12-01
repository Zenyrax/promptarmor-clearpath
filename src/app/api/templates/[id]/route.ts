import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import { templateTextFields } from "@/lib/template-validation";
import { deleteTemplate, updateTemplate } from "@/lib/templates";

type Context = { params: Promise<{ id: string }> };

const updateSchema = z.object(templateTextFields);

/** Changes a template's name and wording. Compliance only. */
export async function PATCH(request: Request, { params }: Context) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;

  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return jsonError(404, "Template not found.");

  const { data, error } = await parseJsonBody(request, updateSchema);
  if (error) return error;

  if (!(await updateTemplate(user, id.data, data))) {
    return jsonError(404, "Template not found.");
  }
  return new Response(null, { status: 204 });
}

/** Removes a template. Compliance only. */
export async function DELETE(_request: Request, { params }: Context) {
  const { user, error } = await authenticateRequest({ role: "compliance" });
  if (error) return error;

  const id = z.uuid().safeParse((await params).id);
  if (!id.success || !(await deleteTemplate(user, id.data))) {
    return jsonError(404, "Template not found.");
  }
  return new Response(null, { status: 204 });
}
