import { z } from "zod";
import { PRODUCT_TYPES } from "@/db/schema";
import { authenticateRequest } from "@/lib/auth";
import {
  DuplicateRuleError,
  createRule,
  listRulesByProduct,
} from "@/lib/copy-rules";
import { COPY_RULES_ENABLED } from "@/lib/features";
import { jsonError, parseJsonBody } from "@/lib/http";
import { ruleTextFields } from "@/lib/rule-validation";

/**
 * All rules grouped by product type, or with `?productType=` just that
 * product's list. Readable by both roles: marketers need them to check copy.
 */
export async function GET(request: Request) {
  const { error } = await authenticateRequest();
  if (error) return error;
  if (!COPY_RULES_ENABLED) return jsonError(404, "Not found.");

  const rules = await listRulesByProduct();
  const requested = new URL(request.url).searchParams.get("productType");
  if (requested === null) return Response.json({ rules });

  const productType = z.enum(PRODUCT_TYPES).safeParse(requested);
  if (!productType.success) {
    return jsonError(
      400,
      `productType must be one of: ${PRODUCT_TYPES.join(", ")}.`,
    );
  }
  return Response.json({ rules: rules[productType.data] });
}

const createSchema = z.object({
  productType: z.enum(PRODUCT_TYPES, "Choose a product type."),
  ...ruleTextFields,
});

/** Adds a required phrase for a product type. Compliance only. */
export async function POST(request: Request) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;
  if (!COPY_RULES_ENABLED) return jsonError(404, "Not found.");

  const { data, error } = await parseJsonBody(request, createSchema);
  if (error) return error;

  try {
    const rule = await createRule(user, data);
    return Response.json({ id: rule.id }, { status: 201 });
  } catch (err) {
    if (err instanceof DuplicateRuleError) {
      return jsonError(409, "This product already requires that phrase.");
    }
    throw err;
  }
}
