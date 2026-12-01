import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { listGuidelinesByProduct } from "@/lib/guidelines";
import { listActiveProducts } from "@/lib/products";
import { getTemplate } from "@/lib/templates";
import { ReviewForm } from "../review-form";

export const metadata: Metadata = { title: "New review request" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function NewReviewPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className="mx-auto max-w-2xl">
      <Link
        href="/reviews"
        className="text-sm text-zinc-600 underline-offset-2 hover:underline"
      >
        ← Back to requests
      </Link>
      <h1 className="mt-3 text-xl font-semibold tracking-tight">
        New review request
      </h1>
      <p className="mt-1 text-sm text-zinc-600">
        Upload the material, paste its copy, and add any context compliance
        should know.
      </p>
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <MarketerOnly searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function MarketerOnly({ searchParams }: { searchParams: SearchParams }) {
  await requireRole("marketer");

  // `?template=<id>` starts the request from one of compliance's templates:
  // its product and wording are filled in for the marketer to adapt.
  const templateId = z.uuid().safeParse((await searchParams).template);
  const [products, guidelines, found] = await Promise.all([
    listActiveProducts(),
    listGuidelinesByProduct(),
    templateId.success ? getTemplate(templateId.data) : null,
  ]);
  // A template whose product has been archived cannot start a request.
  const product = products.find((option) => option.id === found?.productId);
  const template = product ? found : null;

  return (
    <>
      {template && (
        <p className="mt-4 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-900">
          Started from the template{" "}
          <span className="font-semibold">“{template.name}”</span>. Replace
          anything in [square brackets] and adapt the wording as needed.{" "}
          <Link
            href="/reviews/new"
            className="font-medium underline underline-offset-2"
          >
            Start blank instead
          </Link>
        </p>
      )}
      <ReviewForm
        // A different template is a different starting point, so the form
        // is rebuilt rather than keeping what was in it.
        key={template?.id ?? "blank"}
        target={{ kind: "create" }}
        initial={
          template
            ? {
                title: "",
                productId: template.productId,
                productName: product?.name ?? "",
                channel: "",
                affiliateName: null,
                neededBy: null,
                copy: template.body,
                notes: "",
                files: [],
              }
            : undefined
        }
        products={products}
        guidelines={guidelines}
      />
    </>
  );
}
