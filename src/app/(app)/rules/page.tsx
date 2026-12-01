import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PRODUCT_TYPES } from "@/db/schema";
import { requireRole } from "@/lib/auth";
import { listRulesByProduct } from "@/lib/copy-rules";
import { COPY_RULES_ENABLED } from "@/lib/features";
import { PRODUCT_TYPE_LABELS } from "@/lib/labels";
import { AddRuleForm, RuleItem } from "./rule-forms";

export const metadata: Metadata = { title: "Rules" };

export default function RulesPage() {
  if (!COPY_RULES_ENABLED) notFound();

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-xl font-semibold tracking-tight">Automated checks</h1>
      <p className="mt-1 text-sm text-zinc-600">
        Phrases that copy must contain, by product. Marketers are warned
        before they submit copy that is missing one, and each request shows
        which checks its copy passes.
      </p>
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <Rules />
      </Suspense>
    </div>
  );
}

async function Rules() {
  await requireRole("compliance");
  const rules = await listRulesByProduct();

  return (
    <>
      <AddRuleForm />

      {PRODUCT_TYPES.map((type) => (
        <section key={type} className="mt-8" aria-labelledby={`rules-${type}`}>
          <h2 id={`rules-${type}`} className="text-sm font-semibold">
            {PRODUCT_TYPE_LABELS[type]}
            <span className="ml-2 font-normal text-zinc-500">
              {rules[type].length}
            </span>
          </h2>
          {rules[type].length === 0 ? (
            <p className="mt-2 text-sm text-zinc-500">
              No required phrases yet.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
              {rules[type].map((rule) => (
                <RuleItem key={rule.id} rule={rule} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
