import { z } from "zod";
import { authenticateRequest } from "@/lib/auth";
import { listGuidelinesFor } from "@/lib/guidelines";
import { jsonError, parseJsonBody } from "@/lib/http";
import {
  DuplicateProductNameError,
  getProduct,
  updateProduct,
} from "@/lib/products";
import {
  DUPLICATE_NAME_MESSAGE,
  productDescription,
  productName,
} from "@/lib/product-validation";
import { listTemplatesFor } from "@/lib/templates";

type Context = { params: Promise<{ id: string }> };

async function readId(params: Context["params"]) {
  const id = z.uuid().safeParse((await params).id);
  return id.success ? id.data : null;
}

/** One product with its guidelines and templates. Readable by both roles. */
export async function GET(_request: Request, { params }: Context) {
  const { error } = await authenticateRequest();
  if (error) return error;

  const id = await readId(params);
  const product = id ? await getProduct(id) : null;
  if (!id || !product) return jsonError(404, "Product not found.");

  const [guidelines, templates] = await Promise.all([
    listGuidelinesFor(id),
    listTemplatesFor(id),
  ]);
  return Response.json({ product: { ...product, guidelines, templates } });
}

const updateSchema = z
  .object({
    name: productName.optional(),
    description: productDescription.optional(),
    // true archives it (hidden from new requests); false restores it.
    archived: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined ||
      value.description !== undefined ||
      value.archived !== undefined,
    { message: "Nothing to change." },
  );

/** Renames, redescribes, archives or restores a product. Compliance only. */
export async function PATCH(request: Request, { params }: Context) {
  const { user, error: authError } = await authenticateRequest({
    role: "compliance",
  });
  if (authError) return authError;

  const id = await readId(params);
  if (!id) return jsonError(404, "Product not found.");

  const { data, error } = await parseJsonBody(request, updateSchema);
  if (error) return error;

  try {
    if (!(await updateProduct(user, id, data))) {
      return jsonError(404, "Product not found.");
    }
  } catch (err) {
    if (err instanceof DuplicateProductNameError) {
      return jsonError(409, DUPLICATE_NAME_MESSAGE);
    }
    throw err;
  }
  return new Response(null, { status: 204 });
}
