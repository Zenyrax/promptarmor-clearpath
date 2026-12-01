import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { jsonError, parseJsonBody } from "@/lib/http";
import {
  DuplicateProductNameError,
  createProduct,
  listProductsWithCounts,
  parseProductSearch,
} from "@/lib/products";
import {
  DUPLICATE_NAME_MESSAGE,
  productDescription,
  productName,
} from "@/lib/product-validation";

/**
 * One page of products, active first, with how many guidelines, templates
 * and open requests each has; `?q=` searches name and description, `?page=`
 * picks the page. Readable by both roles.
 */
export async function GET(request: Request) {
  const { error } = await authenticateRequest();
  if (error) return error;
  const params = new URL(request.url).searchParams;
  const search = parseProductSearch((name) => params.get(name) ?? undefined);
  return Response.json(await listProductsWithCounts(search));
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
