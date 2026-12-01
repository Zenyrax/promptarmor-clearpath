import "server-only";
import {
  and,
  asc,
  count,
  eq,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  OPEN_REVIEW_STATUSES,
  guidelines,
  products,
  reviewAssets,
  reviewRequests,
  templates,
} from "@/db/schema";
import type { CurrentUser } from "./auth";

// Products are what ClearPath markets: credit cards, personal loans, and
// whatever compliance adds. Callers must authenticate first. Anyone signed in
// may read them; only compliance reviewers may create or change them.

function assertCompliance(user: CurrentUser) {
  if (user.role !== "compliance") {
    throw new Error("Only compliance reviewers can manage products.");
  }
}

/** A product name is already taken (names are unique, ignoring case). */
export class DuplicateProductNameError extends Error {}

function isUniqueViolation(error: unknown) {
  // postgres-js puts the SQLSTATE on the error, or on its cause via drizzle.
  const code =
    (error as { code?: string; cause?: { code?: string } })?.code ??
    (error as { cause?: { code?: string } })?.cause?.code;
  return code === "23505";
}

/** The products marketers can choose for a new request, oldest first. */
export async function listActiveProducts() {
  return db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(isNull(products.archivedAt))
    .orderBy(asc(products.createdAt), asc(products.id));
}

/** How many products the marketers' Guidelines and Templates pages show at once. */
export const PRODUCTS_PER_PAGE = 10;

export const MAX_PRODUCT_SEARCH_LENGTH = 100;

/** Products whose name or description contains `q`, ignoring case. */
function matchesSearch(q: string | undefined) {
  if (!q) return undefined;
  // Escape LIKE wildcards so the search text is matched literally.
  const pattern = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  return or(
    ilike(products.name, pattern),
    ilike(products.description, pattern),
  );
}

/** Clamps a requested page to 1..pageCount for `total` products. */
function pageOf(requested: number, total: number) {
  const pageCount = Math.max(1, Math.ceil(total / PRODUCTS_PER_PAGE));
  return { page: Math.min(Math.max(1, requested), pageCount), pageCount };
}

/**
 * One page of the products still offered, oldest first, optionally narrowed
 * to those whose name or description contains `q` (ignoring case). A page
 * past the end shows the last page instead.
 */
export async function searchActiveProducts(options: {
  q?: string;
  page: number;
}) {
  const where = and(isNull(products.archivedAt), matchesSearch(options.q));

  const [{ total }] = await db
    .select({ total: count() })
    .from(products)
    .where(where);
  const { page, pageCount } = pageOf(options.page, total);

  const rows = await db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(where)
    .orderBy(asc(products.createdAt), asc(products.id))
    .limit(PRODUCTS_PER_PAGE)
    .offset((page - 1) * PRODUCTS_PER_PAGE);

  return { products: rows, total, page, pageCount };
}

/** Reads `q` and `page` from URL parameters, ignoring anything invalid. */
export function parseProductSearch(get: (name: string) => string | undefined) {
  const q = get("q")?.trim().slice(0, MAX_PRODUCT_SEARCH_LENGTH) || undefined;
  const page = Number.parseInt(get("page") ?? "", 10);
  return { q, page: Number.isFinite(page) && page > 0 ? page : 1 };
}

/**
 * One page of products with how much hangs off each, for compliance's
 * products page: active products first, then archived ones, each oldest
 * first, optionally narrowed by a search on name and description. A page past
 * the end shows the last page instead.
 */
export async function listProductsWithCounts(
  options: { q?: string; page: number } = { page: 1 },
) {
  const where = matchesSearch(options.q);
  const [{ total }] = await db
    .select({ total: count() })
    .from(products)
    .where(where);
  const { page, pageCount } = pageOf(options.page, total);

  const rows = await db
    .select({
      id: products.id,
      name: products.name,
      description: products.description,
      archivedAt: products.archivedAt,
    })
    .from(products)
    .where(where)
    .orderBy(
      sql`${products.archivedAt} is not null`,
      asc(products.createdAt),
      asc(products.id),
    )
    .limit(PRODUCTS_PER_PAGE)
    .offset((page - 1) * PRODUCTS_PER_PAGE);
  if (rows.length === 0) return { products: [], total, page, pageCount };

  // Counts for just this page's products.
  const ids = rows.map((row) => row.id);
  const [guidelineCounts, templateCounts, openCounts] = await Promise.all([
    db
      .select({ productId: guidelines.productId, total: count() })
      .from(guidelines)
      .where(inArray(guidelines.productId, ids))
      .groupBy(guidelines.productId),
    db
      .select({ productId: templates.productId, total: count() })
      .from(templates)
      .where(inArray(templates.productId, ids))
      .groupBy(templates.productId),
    db
      .select({ productId: reviewAssets.productId, total: count() })
      .from(reviewRequests)
      .innerJoin(reviewAssets, eq(reviewAssets.id, reviewRequests.assetId))
      .where(
        and(
          inArray(reviewRequests.status, [...OPEN_REVIEW_STATUSES]),
          inArray(reviewAssets.productId, ids),
        ),
      )
      .groupBy(reviewAssets.productId),
  ]);
  const byProduct = (list: { productId: string; total: number }[]) =>
    new Map(list.map((row) => [row.productId, row.total]));
  const guidelineTotals = byProduct(guidelineCounts);
  const templateTotals = byProduct(templateCounts);
  const openTotals = byProduct(openCounts);
  return {
    products: rows.map((product) => ({
      ...product,
      guidelines: guidelineTotals.get(product.id) ?? 0,
      templates: templateTotals.get(product.id) ?? 0,
      openRequests: openTotals.get(product.id) ?? 0,
    })),
    total,
    page,
    pageCount,
  };
}

/** One product, or null. */
export async function getProduct(id: string) {
  const [product] = await db
    .select({
      id: products.id,
      name: products.name,
      description: products.description,
      archivedAt: products.archivedAt,
    })
    .from(products)
    .where(eq(products.id, id))
    .limit(1);
  return product ?? null;
}

export async function createProduct(
  user: CurrentUser,
  input: { name: string; description: string },
) {
  assertCompliance(user);
  try {
    const [product] = await db
      .insert(products)
      .values({ ...input, createdBy: user.id })
      .returning({ id: products.id });
    return product;
  } catch (error) {
    if (isUniqueViolation(error)) throw new DuplicateProductNameError();
    throw error;
  }
}

/**
 * Renames, redescribes, archives or restores a product. Returns false if
 * there is no such product.
 */
export async function updateProduct(
  user: CurrentUser,
  id: string,
  input: { name?: string; description?: string; archived?: boolean },
) {
  assertCompliance(user);
  try {
    const updated = await db
      .update(products)
      .set({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
        ...(input.archived !== undefined
          ? { archivedAt: input.archived ? sql`now()` : null }
          : {}),
      })
      .where(eq(products.id, id))
      .returning({ id: products.id });
    return updated.length > 0;
  } catch (error) {
    if (isUniqueViolation(error)) throw new DuplicateProductNameError();
    throw error;
  }
}
