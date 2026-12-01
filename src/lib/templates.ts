import "server-only";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { templates } from "@/db/schema";
import type { CurrentUser } from "./auth";
import type { Template } from "./template-types";

// Callers must authenticate first. Anyone signed in may read the templates;
// only compliance reviewers may change them.

function assertCompliance(user: CurrentUser) {
  if (user.role !== "compliance") {
    throw new Error("Only compliance reviewers can manage templates.");
  }
}

/** Templates keyed by product id. A product with none is simply absent. */
export type TemplatesByProduct = Record<string, Template[]>;

/** Every template, grouped by product, oldest first within each. */
export async function listTemplatesByProduct(): Promise<TemplatesByProduct> {
  const rows = await db
    .select({
      id: templates.id,
      productId: templates.productId,
      name: templates.name,
      body: templates.body,
    })
    .from(templates)
    .orderBy(asc(templates.createdAt), asc(templates.id));

  const grouped: TemplatesByProduct = {};
  for (const { productId, ...template } of rows) {
    (grouped[productId] ??= []).push(template);
  }
  return grouped;
}

/** The templates of just these products, grouped by product id. */
export async function listTemplatesForProducts(
  productIds: string[],
): Promise<TemplatesByProduct> {
  if (productIds.length === 0) return {};
  const rows = await db
    .select({
      id: templates.id,
      productId: templates.productId,
      name: templates.name,
      body: templates.body,
    })
    .from(templates)
    .where(inArray(templates.productId, productIds))
    .orderBy(asc(templates.createdAt), asc(templates.id));

  const grouped: TemplatesByProduct = {};
  for (const { productId, ...item } of rows) {
    (grouped[productId] ??= []).push(item);
  }
  return grouped;
}

/** One product's templates, oldest first. */
export async function listTemplatesFor(productId: string) {
  return db
    .select({ id: templates.id, name: templates.name, body: templates.body })
    .from(templates)
    .where(eq(templates.productId, productId))
    .orderBy(asc(templates.createdAt), asc(templates.id));
}

/** One template with its product, or null. Used to start a request from it. */
export async function getTemplate(id: string) {
  const [template] = await db
    .select({
      id: templates.id,
      productId: templates.productId,
      name: templates.name,
      body: templates.body,
    })
    .from(templates)
    .where(eq(templates.id, id))
    .limit(1);
  return template ?? null;
}

export async function createTemplate(
  user: CurrentUser,
  // The caller checks the product exists.
  input: { productId: string; name: string; body: string },
) {
  assertCompliance(user);
  const [template] = await db
    .insert(templates)
    .values({ ...input, createdBy: user.id })
    .returning({ id: templates.id });
  return template;
}

/** Changes a template's name and wording. Returns false if it does not exist. */
export async function updateTemplate(
  user: CurrentUser,
  id: string,
  input: { name: string; body: string },
) {
  assertCompliance(user);
  const updated = await db
    .update(templates)
    .set({ ...input, updatedAt: sql`now()` })
    .where(eq(templates.id, id))
    .returning({ id: templates.id });
  return updated.length > 0;
}

/** Returns false if there was no such template. */
export async function deleteTemplate(user: CurrentUser, id: string) {
  assertCompliance(user);
  const deleted = await db
    .delete(templates)
    .where(eq(templates.id, id))
    .returning({ id: templates.id });
  return deleted.length > 0;
}
