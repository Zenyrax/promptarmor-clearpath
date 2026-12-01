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

export const metadata: Metadata = { title: "Revise and resubmit" };

type Params = Promise<{ id: string }>;

export default function ResubmitPage({ params }: { params: Params }) {
  return (
    <div className="mx-auto max-w-2xl">
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <Resubmit params={params} />
      </Suspense>
    </div>
  );
}

async function Resubmit({ params }: { params: Params }) {
  const user = await requireRole("marketer");

  const id = z.uuid().safeParse((await params).id);
  const review = id.success ? await getReview(id.data, user) : null;
  if (!review) notFound();
  // Already started as a draft: carry on with that instead.
  if (review.laterDraftId) redirect(`/reviews/${review.laterDraftId}/edit`);
  // Not rejected, or already superseded: nothing to revise here.
  if (!review.canResubmit) redirect(`/reviews/${review.id}`);

  return (
    <>
      <Link
        href={`/reviews/${review.id}`}
        className="text-sm text-zinc-600 underline-offset-2 hover:underline"
      >
        ← Back to version {review.version}
      </Link>
      <h1 className="mt-3 text-xl font-semibold tracking-tight">
        Revise and resubmit
      </h1>
      <p className="mt-1 text-sm text-zinc-600">
        This will be version {review.version + 1}. Compliance will see it
        alongside the earlier versions.
      </p>

      {review.decisionNotes && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4">
          <p className="text-sm font-medium text-red-900">
            Why version {review.version} was rejected
            {review.reviewer && <> by {review.reviewer}</>}
          </p>
          <p className="mt-1 text-sm leading-6 whitespace-pre-wrap text-red-900 wrap-anywhere">
            {review.decisionNotes}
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
          kind: "resubmit",
          previousId: review.id,
          previousVersion: review.version,
        }}
        initial={{
          title: review.title,
          productId: review.productId,
          productName: review.productName,
          channel: review.channel,
          affiliateName: review.affiliateName,
          neededBy: review.neededBy,
          copy: review.copy,
          notes: "",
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
