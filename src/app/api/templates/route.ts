import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import { getProduct } from "@/lib/products";
import { templateTextFields } from "@/lib/template-validation";
import { createTemplate, listTemplatesByProduct } from "@/lib/templates";

/**
 * All templates grouped by product id, or with `?productId=` just that
 * product's list. Readable by both roles.
 */
export async function GET(request: Request) {
  const { error } = await authenticateRequest();
  if (error) return error;

  const all = await listTemplatesByProduct();
  const requested = new URL(request.url).searchParams.get("productId");
  if (requested === null) return Response.json({ templates: all });

  const productId = z.uuid().safeParse(requested);
  if (!productId.success || !(await getProduct(productId.data))) {
    return jsonError(404, "Product not found.");
  }
  return Response.json({ templates: all[productId.data] ?? [] });
}

const createSchema = z.object({
  productId: z.uuid("Choose a product."),
  ...templateTextFields,
});

/** Adds a template for a product. Compliance only. */
export async function POST(request: Request) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;

  const { data, error } = await parseJsonBody(request, createSchema);
  if (error) return error;

  if (!(await getProduct(data.productId))) {
    return jsonError(404, "Product not found.");
  }
  const template = await createTemplate(user, data);
  return Response.json({ id: template.id }, { status: 201 });
}
