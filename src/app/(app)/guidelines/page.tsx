import type { Metadata } from "next";
import { Suspense } from "react";
import { PRODUCT_TYPES } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { listGuidelinesByProduct } from "@/lib/guidelines";
import { PRODUCT_TYPE_LABELS } from "@/lib/labels";
import { AddGuidelineForm, GuidelineItem } from "./guideline-forms";

export const metadata: Metadata = { title: "Guidelines" };

export default function GuidelinesPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-xl font-semibold tracking-tight">Guidelines</h1>
      <p className="mt-1 text-sm text-zinc-600">
        Compliance&apos;s guidance for each product. Marketers see the
        relevant guidelines while writing a request, and the automated review
        uses them when it checks a submission.
      </p>
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <Guidelines />
      </Suspense>
    </div>
  );
}

async function Guidelines() {
  // Everyone can read the guidelines. Only compliance can change them.
  const user = await requireUser();
  const canManage = user.role === "compliance";
  const guidelines = await listGuidelinesByProduct();

  return (
    <>
      {canManage && <AddGuidelineForm />}

      {PRODUCT_TYPES.map((type) => (
        <section
          key={type}
          className="mt-8"
          aria-labelledby={`guidelines-${type}`}
        >
          <h2 id={`guidelines-${type}`} className="text-sm font-semibold">
            {PRODUCT_TYPE_LABELS[type]}
            <span className="ml-2 font-normal text-zinc-500">
              {guidelines[type].length}
            </span>
          </h2>
          {guidelines[type].length === 0 ? (
            <p className="mt-2 text-sm text-zinc-500">
              No guidelines for this product yet.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
              {guidelines[type].map((guideline) => (
                <GuidelineItem
                  key={guideline.id}
                  guideline={guideline}
                  canManage={canManage}
                />
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
