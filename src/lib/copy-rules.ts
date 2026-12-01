import "server-only";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { PRODUCT_TYPES, copyRules, type ProductType } from "@/db/schema";
import type { CurrentUser } from "./auth";
import { COPY_RULES_ENABLED } from "./features";
import type { CopyRule } from "./rule-matching";

// Callers must authenticate first. Anyone signed in may read the rules (the
// submission form needs them); only compliance reviewers may change them.

function assertCompliance(user: CurrentUser) {
  if (user.role !== "compliance") {
    throw new Error("Only compliance reviewers can manage rules.");
  }
}

export type RulesByProduct = Record<ProductType, CopyRule[]>;

/** Every rule, grouped by product type, oldest first within each. */
export async function listRulesByProduct(): Promise<RulesByProduct> {
  // With the feature off, callers see no rules at all, so the form and the
  // request page have nothing to check or show.
  const rows = !COPY_RULES_ENABLED
    ? []
    : await db
    .select({
      id: copyRules.id,
      productType: copyRules.productType,
      phrase: copyRules.phrase,
      description: copyRules.description,
    })
    .from(copyRules)
    .orderBy(asc(copyRules.createdAt), asc(copyRules.id));

  const grouped = Object.fromEntries(
    PRODUCT_TYPES.map((type) => [type, [] as CopyRule[]]),
  ) as RulesByProduct;
  for (const { productType, ...rule } of rows) grouped[productType].push(rule);
  return grouped;
}

export async function listRulesFor(productType: ProductType) {
  return (await listRulesByProduct())[productType];
}

export class DuplicateRuleError extends Error {}

/** Rethrows a unique-index violation as DuplicateRuleError. */
function rethrowDuplicate(error: unknown): never {
  // Postgres 23505: the unique index on (product, lower(phrase)).
  for (let e = error as { code?: string; cause?: unknown } | undefined; e; ) {
    if (e.code === "23505") throw new DuplicateRuleError();
    e = e.cause as typeof e;
  }
  throw error;
}

export async function createRule(
  user: CurrentUser,
  input: { productType: ProductType; phrase: string; description: string },
) {
  assertCompliance(user);
  try {
    const [rule] = await db
      .insert(copyRules)
      .values({ ...input, createdBy: user.id })
      .returning({ id: copyRules.id });
    return rule;
  } catch (error) {
    rethrowDuplicate(error);
  }
}

/**
 * Changes a rule's phrase and explanation. The product type stays as it is.
 * Returns false if there was no such rule.
 */
export async function updateRule(
  user: CurrentUser,
  id: string,
  input: { phrase: string; description: string },
) {
  assertCompliance(user);
  try {
    const updated = await db
      .update(copyRules)
      .set(input)
      .where(eq(copyRules.id, id))
      .returning({ id: copyRules.id });
    return updated.length > 0;
  } catch (error) {
    rethrowDuplicate(error);
  }
}

/** Returns false if there was no such rule. */
export async function deleteRule(user: CurrentUser, id: string) {
  assertCompliance(user);
  const deleted = await db
    .delete(copyRules)
    .where(eq(copyRules.id, id))
    .returning({ id: copyRules.id });
  return deleted.length > 0;
}
