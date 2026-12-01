import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listGuidelinesForProducts } from "@/lib/guidelines";
import { parseProductSearch, searchActiveProducts } from "@/lib/products";
import { ProductCount, ProductPager, ProductSearch } from "../product-browser";
import { GuidelineItem } from "./guideline-forms";

export const metadata: Metadata = { title: "Guidelines" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function GuidelinesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-xl font-semibold tracking-tight">Guidelines</h1>
      <p className="mt-1 text-sm text-zinc-600">
        Compliance guidelines from the compliance team for each product.
      </p>
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <Guidelines searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/**
 * The marketers' read-only view. Compliance writes guidelines on each
 * product's page, so they are sent there instead.
 */
async function Guidelines({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  if (user.role === "compliance") redirect("/products");

  const params = await searchParams;
  const search = parseProductSearch((name) => {
    const value = params[name];
    return Array.isArray(value) ? value[0] : value;
  });
  const result = await searchActiveProducts(search);
  const guidelines = await listGuidelinesForProducts(
    result.products.map((product) => product.id),
  );
  const state = { basePath: "/guidelines", q: search.q, ...result };

  return (
    <>
      <ProductSearch basePath="/guidelines" q={search.q} />
      <ProductCount {...state} />
      {result.products.map((product) => {
        const list = guidelines[product.id] ?? [];
        return (
          <section
            key={product.id}
            className="mt-8"
            aria-labelledby={`guidelines-${product.id}`}
          >
            <h2
              id={`guidelines-${product.id}`}
              className="text-sm font-semibold"
            >
              {product.name}
              <span className="ml-2 font-normal text-zinc-500">
                {list.length}
              </span>
            </h2>
            {list.length === 0 ? (
              <p className="mt-2 text-sm text-zinc-500">
                No guidelines for this product yet.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
                {list.map((guideline) => (
                  <GuidelineItem
                    key={guideline.id}
                    guideline={guideline}
                    canManage={false}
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
