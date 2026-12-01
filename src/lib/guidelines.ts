import "server-only";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { guidelines } from "@/db/schema";
import type { CurrentUser } from "./auth";
import type { Guideline } from "./guideline-types";

// Callers must authenticate first. Anyone signed in may read the guidelines:
// marketers see them while writing, and the AI pre-check is given them. Only
// compliance reviewers may change them.

function assertCompliance(user: CurrentUser) {
  if (user.role !== "compliance") {
    throw new Error("Only compliance reviewers can manage guidelines.");
  }
}

/** Guidelines keyed by product id. A product with none is simply absent. */
export type GuidelinesByProduct = Record<string, Guideline[]>;

/** Every guideline, grouped by product, oldest first within each. */
export async function listGuidelinesByProduct(): Promise<GuidelinesByProduct> {
  const rows = await db
    .select({
      id: guidelines.id,
      productId: guidelines.productId,
      text: guidelines.text,
    })
    .from(guidelines)
    .orderBy(asc(guidelines.createdAt), asc(guidelines.id));

  const grouped: GuidelinesByProduct = {};
  for (const { productId, ...guideline } of rows) {
    (grouped[productId] ??= []).push(guideline);
  }
  return grouped;
}

/** The guidelines of just these products, grouped by product id. */
export async function listGuidelinesForProducts(
  productIds: string[],
): Promise<GuidelinesByProduct> {
  if (productIds.length === 0) return {};
  const rows = await db
    .select({
      id: guidelines.id,
      productId: guidelines.productId,
      text: guidelines.text,
    })
    .from(guidelines)
    .where(inArray(guidelines.productId, productIds))
    .orderBy(asc(guidelines.createdAt), asc(guidelines.id));

  const grouped: GuidelinesByProduct = {};
  for (const { productId, ...item } of rows) {
    (grouped[productId] ??= []).push(item);
  }
  return grouped;
}

/** One product's guidelines, oldest first. */
export async function listGuidelinesFor(productId: string) {
  return db
    .select({ id: guidelines.id, text: guidelines.text })
    .from(guidelines)
    .where(eq(guidelines.productId, productId))
    .orderBy(asc(guidelines.createdAt), asc(guidelines.id));
}

export async function createGuideline(
  user: CurrentUser,
  // The caller checks the product exists.
  input: { productId: string; text: string },
) {
  assertCompliance(user);
  const [guideline] = await db
    .insert(guidelines)
    .values({ ...input, createdBy: user.id })
    .returning({ id: guidelines.id });
  return guideline;
}

/** Changes a guideline's wording. Returns false if there was no such guideline. */
export async function updateGuideline(
  user: CurrentUser,
  id: string,
  text: string,
) {
  assertCompliance(user);
  const updated = await db
    .update(guidelines)
    .set({ text, updatedAt: sql`now()` })
    .where(eq(guidelines.id, id))
    .returning({ id: guidelines.id });
  return updated.length > 0;
}

/** Returns false if there was no such guideline. */
export async function deleteGuideline(user: CurrentUser, id: string) {
  assertCompliance(user);
  const deleted = await db
    .delete(guidelines)
    .where(eq(guidelines.id, id))
    .returning({ id: guidelines.id });
  return deleted.length > 0;
}
