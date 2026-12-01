import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { listGuidelinesByProduct } from "@/lib/guidelines";
import { listActiveProducts } from "@/lib/products";
import { withOwnProduct } from "@/lib/product-types";
import { getReview } from "@/lib/reviews";
import { ReviewForm } from "../../review-form";

export const metadata: Metadata = { title: "Edit draft" };

type Params = Promise<{ id: string }>;

export default function EditDraftPage({ params }: { params: Params }) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <EditDraft params={params} />
      </Suspense>
    </div>
  );
}

async function EditDraft({ params }: { params: Params }) {
  const user = await requireRole("marketer");

  const id = z.uuid().safeParse((await params).id);
  // getReview already hides other people's drafts.
  const review = id.success ? await getReview(id.data, user) : null;
  if (!review) notFound();
  // Already submitted: nothing to edit.
  if (review.status !== "draft") redirect(`/reviews/${review.id}`);

  const previous = review.history.find(
    (entry) => entry.version === review.version - 1,
  );

  return (
    <>
      <Link
        href={`/reviews/${review.id}`}
        className="text-sm text-zinc-600 underline-offset-2 hover:underline"
      >
        ← Back to draft
      </Link>
      <h1 className="mt-3 text-xl font-semibold tracking-tight">Edit draft</h1>
      <p className="mt-1 text-sm text-zinc-600">
        {review.version > 1 ? `Draft of version ${review.version}. ` : ""}
        Only you can see this until you submit it.
      </p>

      {previous?.decisionNotes && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-medium text-red-900">
            Why version {previous.version} was rejected
            {previous.reviewer && <> by {previous.reviewer}</>}
          </p>
          <p className="mt-1 text-sm leading-6 whitespace-pre-wrap text-red-900 wrap-anywhere">
            {previous.decisionNotes}
          </p>
        </div>
      )}

      <ReviewForm
        products={withOwnProduct(await listActiveProducts(), {
          id: review.productId,
          name: review.productName,
        })}
        guidelines={await listGuidelinesByProduct()}
        target={{
          kind: "draft",
          draftId: review.id,
          version: review.version,
        }}
        initial={{
          title: review.title,
          productId: review.productId,
          productName: review.productName,
          channel: review.channel,
          affiliateName: review.affiliateName,
          neededBy: review.neededBy,
          copy: review.copy,
          notes: review.notes,
          files: review.files.map(({ id, filename, sizeBytes }) => ({
            id,
            filename,
            sizeBytes,
          })),
        }}
      />
    </>
  );
}
