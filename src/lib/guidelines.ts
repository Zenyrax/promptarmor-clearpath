import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { PRODUCT_TYPES, guidelines, type ProductType } from "@/db/schema";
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

export type GuidelinesByProduct = Record<ProductType, Guideline[]>;

/** Every guideline, grouped by product type, oldest first within each. */
export async function listGuidelinesByProduct(): Promise<GuidelinesByProduct> {
  const rows = await db
    .select({
      id: guidelines.id,
      productType: guidelines.productType,
      text: guidelines.text,
    })
    .from(guidelines)
    .orderBy(asc(guidelines.createdAt), asc(guidelines.id));

  const grouped = Object.fromEntries(
    PRODUCT_TYPES.map((type) => [type, [] as Guideline[]]),
  ) as GuidelinesByProduct;
  for (const { productType, ...guideline } of rows) {
    grouped[productType].push(guideline);
  }
  return grouped;
}

export async function listGuidelinesFor(productType: ProductType) {
  return (await listGuidelinesByProduct())[productType];
}

export async function createGuideline(
  user: CurrentUser,
  input: { productType: ProductType; text: string },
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
