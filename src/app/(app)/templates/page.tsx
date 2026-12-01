import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { parseProductSearch, searchActiveProducts } from "@/lib/products";
import { ProductCount, ProductPager, ProductSearch } from "../product-browser";
import { listTemplatesForProducts } from "@/lib/templates";
import { TemplateItem } from "./template-forms";

export const metadata: Metadata = { title: "Templates" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function TemplatesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-xl font-semibold tracking-tight">Templates</h1>
      <p className="mt-1 text-sm text-zinc-600">
        Pre-written copy from the compliance team for each product.
      </p>
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <Templates searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/**
 * The marketers' view: read a template, or start a request from it.
 * Compliance writes templates on each product's page, so they are sent there.
 */
async function Templates({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  if (user.role === "compliance") redirect("/products");

  const params = await searchParams;
  const search = parseProductSearch((name) => {
    const value = params[name];
    return Array.isArray(value) ? value[0] : value;
  });
  const result = await searchActiveProducts(search);
  const templates = await listTemplatesForProducts(
    result.products.map((product) => product.id),
  );
  const state = { basePath: "/templates", q: search.q, ...result };

  return (
    <>
      <ProductSearch basePath="/templates" q={search.q} />
      <ProductCount {...state} />
      {result.products.map((product) => {
        const list = templates[product.id] ?? [];
        return (
          <section
            key={product.id}
            className="mt-8"
            aria-labelledby={`templates-${product.id}`}
          >
            <h2
              id={`templates-${product.id}`}
              className="text-sm font-semibold"
            >
              {product.name}
              <span className="ml-2 font-normal text-zinc-500">
                {list.length}
              </span>
            </h2>
            {list.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">
                No templates for this product yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-3">
                {list.map((template) => (
                  <TemplateItem
                    key={template.id}
                    template={template}
                    canManage={false}
                    canUse
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
      <ProductPager {...state} />
    </>
  );
}
