import { z } from "zod";
import { PRODUCT_TYPES } from "@/db/schema";
import { authenticateRequest } from "@/lib/auth";
import { MAX_GUIDELINE_LENGTH } from "@/lib/guideline-types";
import { createGuideline, listGuidelinesByProduct } from "@/lib/guidelines";
import { jsonError, parseJsonBody } from "@/lib/http";

/**
 * All guidelines grouped by product type, or with `?productType=` just that
 * product's list. Readable by both roles.
 */
export async function GET(request: Request) {
  const { error } = await authenticateRequest();
  if (error) return error;

  const all = await listGuidelinesByProduct();
  const requested = new URL(request.url).searchParams.get("productType");
  if (requested === null) return Response.json({ guidelines: all });

  const productType = z.enum(PRODUCT_TYPES).safeParse(requested);
  if (!productType.success) {
    return jsonError(
      400,
      `productType must be one of: ${PRODUCT_TYPES.join(", ")}.`,
    );
  }
  return Response.json({ guidelines: all[productType.data] });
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
  productType: z.enum(PRODUCT_TYPES, "Choose a product type."),
  text: guidelineText,
});

/** Adds a guideline for a product type. Compliance only. */
export async function POST(request: Request) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;

  const { data, error } = await parseJsonBody(request, createSchema);
  if (error) return error;

  const guideline = await createGuideline(user, data);
  return Response.json({ id: guideline.id }, { status: 201 });
}
