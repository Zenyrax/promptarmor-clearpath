import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { DuplicateRuleError, deleteRule, updateRule } from "@/lib/copy-rules";
import { COPY_RULES_ENABLED } from "@/lib/features";
import { jsonError, parseJsonBody } from "@/lib/http";
import { ruleTextFields } from "@/lib/rule-validation";

type Context = { params: Promise<{ id: string }> };

const updateSchema = z.object(ruleTextFields);

/** Changes a rule's phrase and explanation. Compliance only. */
export async function PATCH(request: Request, { params }: Context) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;
  if (!COPY_RULES_ENABLED) return jsonError(404, "Not found.");

  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return jsonError(404, "Rule not found.");

  const { data, error } = await parseJsonBody(request, updateSchema);
  if (error) return error;

  try {
    if (!(await updateRule(user, id.data, data))) {
      return jsonError(404, "Rule not found.");
    }
    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof DuplicateRuleError) {
      return jsonError(409, "This product already requires that phrase.");
    }
    throw err;
  }
}

/** Removes a rule. Compliance only. */
export async function DELETE(_request: Request, { params }: Context) {
  const { user, error } = await authenticateRequest({ role: "compliance" });
  if (error) return error;
  if (!COPY_RULES_ENABLED) return jsonError(404, "Not found.");

  const id = z.uuid().safeParse((await params).id);
  if (!id.success || !(await deleteRule(user, id.data))) {
    return jsonError(404, "Rule not found.");
  }
  return new Response(null, { status: 204 });
}
