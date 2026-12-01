import "server-only";
import { asc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { PRODUCT_TYPES, templates, type ProductType } from "@/db/schema";
import type { CurrentUser } from "./auth";
import type { Template } from "./template-types";

// Callers must authenticate first. Anyone signed in may read the templates;
// only compliance reviewers may change them.

function assertCompliance(user: CurrentUser) {
  if (user.role !== "compliance") {
    throw new Error("Only compliance reviewers can manage templates.");
  }
}

export type TemplatesByProduct = Record<ProductType, Template[]>;

/** Every template, grouped by product type, oldest first within each. */
export async function listTemplatesByProduct(): Promise<TemplatesByProduct> {
  const rows = await db
    .select({
      id: templates.id,
      productType: templates.productType,
      name: templates.name,
      body: templates.body,
    })
    .from(templates)
    .orderBy(asc(templates.createdAt), asc(templates.id));

  const grouped = Object.fromEntries(
    PRODUCT_TYPES.map((type) => [type, [] as Template[]]),
  ) as TemplatesByProduct;
  for (const { productType, ...template } of rows) {
    grouped[productType].push(template);
  }
  return grouped;
}

/** One template with its product type, or null. Used to start a request from it. */
export async function getTemplate(id: string) {
  const [template] = await db
    .select({
      id: templates.id,
      productType: templates.productType,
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
  input: { productType: ProductType; name: string; body: string },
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
