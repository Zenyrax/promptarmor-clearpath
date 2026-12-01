import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listProductsWithCounts, parseProductSearch } from "@/lib/products";
import { ProductCount, ProductPager, ProductSearch } from "../product-browser";
import { AddProductForm } from "./product-forms";

export const metadata: Metadata = { title: "Products" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function ProductsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-xl font-semibold tracking-tight">Products</h1>
      <p className="mt-1 text-sm text-zinc-600">
        Each product&apos;s guidelines and templates. Marketers see them while
        writing, and the automated review follows the guidelines.
      </p>
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <Products searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** Compliance only: marketers read guidelines and templates on their pages. */
async function Products({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  if (user.role !== "compliance") redirect("/guidelines");

  const params = await searchParams;
  const search = parseProductSearch((name) => {
    const value = params[name];
    return Array.isArray(value) ? value[0] : value;
  });
  const result = await listProductsWithCounts(search);
  const products = result.products;
  const state = { basePath: "/products", q: search.q, ...result };

  return (
    <>
      <ProductSearch basePath="/products" q={search.q} />
      <ProductCount {...state} />
      {products.length > 0 && (
        <ul className="mt-3 divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
          {products.map((product) => (
            <li key={product.id}>
              <Link
                href={`/products/${product.id}`}
                className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-brand-50"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    {product.name}
                    {product.archivedAt && (
                      <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
                        Archived
                      </span>
                    )}
                  </span>
                  {product.description && (
                    <span className="mt-0.5 block truncate text-sm text-zinc-600">
                      {product.description}
                    </span>
                  )}
                  <span className="mt-0.5 block text-xs text-zinc-500">
                    {plural(product.guidelines, "guideline")} ·{" "}
                    {plural(product.templates, "template")} ·{" "}
                    {plural(product.openRequests, "open request")}
                  </span>
                </span>
                <span aria-hidden="true" className="shrink-0 text-zinc-400">
                  →
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <ProductPager {...state} />

      <AddProductForm />
    </>
  );
}
