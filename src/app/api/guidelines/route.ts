import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { MAX_GUIDELINE_LENGTH } from "@/lib/guideline-types";
import { createGuideline, listGuidelinesByProduct } from "@/lib/guidelines";
import { jsonError, parseJsonBody } from "@/lib/http";
import { getProduct } from "@/lib/products";

/**
 * All guidelines grouped by product id, or with `?productId=` just that
 * product's list. Readable by both roles.
 */
export async function GET(request: Request) {
  const { error } = await authenticateRequest();
  if (error) return error;

  const all = await listGuidelinesByProduct();
  const requested = new URL(request.url).searchParams.get("productId");
  if (requested === null) return Response.json({ guidelines: all });

  const productId = z.uuid().safeParse(requested);
  if (!productId.success || !(await getProduct(productId.data))) {
    return jsonError(404, "Product not found.");
  }
  return Response.json({ guidelines: all[productId.data] ?? [] });
}

const guidelineText = z
  .string("Write the guideline.")
  .trim()
  .min(1, "Write the guideline.")
  .max(
    MAX_GUIDELINE_LENGTH,
    `A guideline can be at most ${MAX_GUIDELINE_LENGTH} characters.`,
  );

const createSchema = z.object({
  productId: z.uuid("Choose a product."),
  text: guidelineText,
});

/** Adds a guideline for a product. Compliance only. */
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
  const guideline = await createGuideline(user, data);
  return Response.json({ id: guideline.id }, { status: 201 });
}
