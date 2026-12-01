import { z } from "zod";
import { PRODUCT_TYPES } from "@/db/schema";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import { templateTextFields } from "@/lib/template-validation";
import { createTemplate, listTemplatesByProduct } from "@/lib/templates";

/**
 * All templates grouped by product type, or with `?productType=` just that
 * product's list. Readable by both roles.
 */
export async function GET(request: Request) {
  const { error } = await authenticateRequest();
  if (error) return error;

  const all = await listTemplatesByProduct();
  const requested = new URL(request.url).searchParams.get("productType");
  if (requested === null) return Response.json({ templates: all });

  const productType = z.enum(PRODUCT_TYPES).safeParse(requested);
  if (!productType.success) {
    return jsonError(
      400,
      `productType must be one of: ${PRODUCT_TYPES.join(", ")}.`,
    );
  }
  return Response.json({ templates: all[productType.data] });
}

const createSchema = z.object({
  productType: z.enum(PRODUCT_TYPES, "Choose a product type."),
  ...templateTextFields,
});

/** Adds a template for a product type. Compliance only. */
export async function POST(request: Request) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;

  const { data, error } = await parseJsonBody(request, createSchema);
  if (error) return error;

  const template = await createTemplate(user, data);
  return Response.json({ id: template.id }, { status: 201 });
}
