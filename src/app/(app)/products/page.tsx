import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { listProductsWithCounts } from "@/lib/products";
import { AddProductForm } from "./product-forms";

export const metadata: Metadata = { title: "Products" };

export default function ProductsPage() {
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
        <Products />
      </Suspense>
    </div>
  );
}

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** Compliance only: marketers read guidelines and templates on their pages. */
async function Products() {
  const user = await requireUser();
  if (user.role !== "compliance") redirect("/guidelines");

  const products = await listProductsWithCounts();

  return (
    <>
      <ul className="mt-6 divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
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

      <AddProductForm />
    </>
  );
}
