import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { listGuidelinesFor } from "@/lib/guidelines";
import { getProduct } from "@/lib/products";
import { listTemplatesFor } from "@/lib/templates";
import {
  AddGuidelineForm,
  GuidelineItem,
} from "../../guidelines/guideline-forms";
import { AddTemplateForm, TemplateItem } from "../../templates/template-forms";
import { ProductHeader } from "../product-forms";

export const metadata: Metadata = { title: "Product" };

type Params = Promise<{ id: string }>;

export default function ProductPage({ params }: { params: Params }) {
  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/products"
        className="text-sm text-zinc-600 underline-offset-2 hover:underline"
      >
        ← All products
      </Link>
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <Product params={params} />
      </Suspense>
    </div>
  );
}

/** Compliance only: one product, with its guidelines and templates. */
async function Product({ params }: { params: Params }) {
  const user = await requireUser();
  if (user.role !== "compliance") redirect("/guidelines");

  const id = z.uuid().safeParse((await params).id);
  const product = id.success ? await getProduct(id.data) : null;
  if (!product) notFound();

  const [guidelines, templates] = await Promise.all([
    listGuidelinesFor(product.id),
    listTemplatesFor(product.id),
  ]);

  return (
    <div className="mt-3">
      <ProductHeader
        product={{
          id: product.id,
          name: product.name,
          description: product.description,
          archived: product.archivedAt !== null,
        }}
      />

      <section className="mt-8" aria-labelledby="guidelines-heading">
        <h2 id="guidelines-heading" className="text-sm font-semibold">
          Guidelines
          <span className="ml-2 font-normal text-zinc-500">
            {guidelines.length}
          </span>
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Shown to marketers while they write, and followed by the automated
          review.
        </p>
        {guidelines.length > 0 && (
          <ul className="mt-3 divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
            {guidelines.map((guideline) => (
              <GuidelineItem
                key={guideline.id}
                guideline={guideline}
                canManage
              />
            ))}
          </ul>
        )}
        <div className="mt-3">
          <AddGuidelineForm productId={product.id} />
        </div>
      </section>

      <section className="mt-10" aria-labelledby="templates-heading">
        <h2 id="templates-heading" className="text-sm font-semibold">
          Templates
          <span className="ml-2 font-normal text-zinc-500">
            {templates.length}
          </span>
        </h2>
        <p className="mt-1 text-sm text-zinc-600">
          Pre-written copy marketers can start a request from.
        </p>
        {templates.length > 0 && (
          <ul className="mt-3 space-y-3">
            {templates.map((template) => (
              <TemplateItem
                key={template.id}
                template={template}
                canManage
                canUse={false}
              />
            ))}
          </ul>
        )}
        <div className="mt-3">
          <AddTemplateForm productId={product.id} />
        </div>
      </section>
    </div>
  );
}
