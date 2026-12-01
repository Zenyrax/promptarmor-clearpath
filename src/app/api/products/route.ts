import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import {
  DuplicateProductNameError,
  createProduct,
  listProductsWithCounts,
} from "@/lib/products";
import {
  DUPLICATE_NAME_MESSAGE,
  productDescription,
  productName,
} from "@/lib/product-validation";

/**
 * Every product, active first, with how many guidelines, templates and open
 * requests each has. Readable by both roles.
 */
export async function GET() {
  const { error } = await authenticateRequest();
  if (error) return error;
  return Response.json({ products: await listProductsWithCounts() });
}

const createSchema = z.object({
  name: productName,
  description: productDescription.default(""),
});

/** Creates a product. Compliance only. */
export async function POST(request: Request) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;

  const { data, error } = await parseJsonBody(request, createSchema);
  if (error) return error;

  try {
    const product = await createProduct(user, data);
    return Response.json({ id: product.id }, { status: 201 });
  } catch (err) {
    if (err instanceof DuplicateProductNameError) {
      return jsonError(409, DUPLICATE_NAME_MESSAGE);
    }
    throw err;
  }
}
