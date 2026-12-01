import type { Metadata } from "next";
import { Suspense } from "react";
import { PRODUCT_TYPES } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { PRODUCT_TYPE_LABELS } from "@/lib/labels";
import { listTemplatesByProduct } from "@/lib/templates";
import { AddTemplateForm, TemplateItem } from "./template-forms";

export const metadata: Metadata = { title: "Templates" };

export default function TemplatesPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="text-xl font-semibold tracking-tight">Templates</h1>
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <Templates />
      </Suspense>
    </div>
  );
}

async function Templates() {
  // Everyone can read the templates. Only compliance can change them, and
  // only marketers can start a request from one.
  const user = await requireUser();
  const canManage = user.role === "compliance";
  const templates = await listTemplatesByProduct();

  return (
    <>
      <p className="mt-1 text-sm text-zinc-600">
        {canManage
          ? "Pre-written copy for each product that marketers can use."
          : "Pre-written copy from the compliance team for each product."}
      </p>

      {canManage && <AddTemplateForm />}

      {PRODUCT_TYPES.map((type) => (
        <section key={type} className="mt-8" aria-labelledby={`templates-${type}`}>
          <h2 id={`templates-${type}`} className="text-sm font-semibold">
            {PRODUCT_TYPE_LABELS[type]}
            <span className="ml-2 font-normal text-zinc-500">
              {templates[type].length}
            </span>
          </h2>
          {templates[type].length === 0 ? (
            <p className="mt-2 text-sm text-zinc-500">
              No templates for this product yet.
            </p>
          ) : (
            <ul className="mt-2 space-y-3">
              {templates[type].map((template) => (
                <TemplateItem
                  key={template.id}
                  template={template}
                  canManage={canManage}
                  canUse={user.role === "marketer"}
                />
              ))}
            </ul>
          )}
        </section>
      ))}
    </>
  );
}
