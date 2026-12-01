"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  MAX_PRODUCT_DESCRIPTION_LENGTH,
  MAX_PRODUCT_NAME_LENGTH,
} from "@/lib/product-types";

// These forms use onSubmit rather than a form action, like the guideline and
// template forms: React resets a form's fields after an action.

async function readError(response: Response) {
  const body = await response.json().catch(() => null);
  return typeof body?.error === "string"
    ? body.error
    : "Something went wrong. Try again.";
}

const fieldClass =
  "mt-1 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-xs outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";
const primaryButton =
  "rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-50";
const secondaryButton =
  "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-brand-50 disabled:opacity-50";

function NameAndDescription({
  name,
  setName,
  description,
  setDescription,
  idPrefix,
}: {
  name: string;
  setName: (value: string) => void;
  description: string;
  setDescription: (value: string) => void;
  idPrefix: string;
}) {
  return (
    <>
      <div>
        <label htmlFor={`${idPrefix}-name`} className="text-sm font-medium">
          Name
        </label>
        <input
          id={`${idPrefix}-name`}
          required
          maxLength={MAX_PRODUCT_NAME_LENGTH}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Home equity line of credit"
          className={fieldClass}
        />
      </div>
      <div>
        <label
          htmlFor={`${idPrefix}-description`}
          className="text-sm font-medium"
        >
          Description{" "}
          <span className="font-normal text-zinc-500">(optional)</span>
        </label>
        <input
          id={`${idPrefix}-description`}
          maxLength={MAX_PRODUCT_DESCRIPTION_LENGTH}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="A revolving credit line secured by the borrower's home."
          className={fieldClass}
        />
      </div>
    </>
  );
}

/** Creates a product, then opens its page to add guidelines and templates. */
export function AddProductForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, description }),
      });
      if (!response.ok) {
        setError(await readError(response));
        setPending(false);
        return;
      }
      const { id } = (await response.json()) as { id: string };
      router.push(`/products/${id}`);
      // Stay busy while the product's page loads.
    } catch {
      setError("Could not reach the server. Try again.");
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mt-6 space-y-4 rounded-lg border border-zinc-200 bg-white p-4"
    >
      <h2 className="text-sm font-semibold">Add a product</h2>
      <NameAndDescription
        name={name}
        setName={setName}
        description={description}
        setDescription={setDescription}
        idPrefix="new-product"
      />
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button type="submit" disabled={pending} className={primaryButton}>
        {pending ? "Adding…" : "Add product"}
      </button>
    </form>
  );
}

/**
 * The top of a product's page: its name and description, with editing, and
 * archiving or restoring it.
 */
export function ProductHeader({
  product,
}: {
  product: {
    id: string;
    name: string;
    description: string;
    archived: boolean;
  };
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState<"save" | "archive" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(product.name);
  const [description, setDescription] = useState(product.description);

  async function patch(
    body: Record<string, unknown>,
    kind: "save" | "archive",
  ) {
    setPending(kind);
    setError(null);
    try {
      const response = await fetch(`/api/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        setError(await readError(response));
        return false;
      }
      router.refresh();
      return true;
    } catch {
      setError("Could not reach the server. Try again.");
      return false;
    } finally {
      setPending(null);
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (await patch({ name, description }, "save")) setEditing(false);
  }

  if (editing) {
    return (
      <form
        onSubmit={save}
        className="space-y-4 rounded-lg border border-zinc-200 bg-white p-4"
      >
        <NameAndDescription
          name={name}
          setName={setName}
          description={description}
          setDescription={setDescription}
          idPrefix="edit-product"
        />
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={pending !== null}
            className={primaryButton}
          >
            {pending === "save" ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            disabled={pending !== null}
            onClick={() => setEditing(false)}
            className={secondaryButton}
          >
            Cancel
          </button>
        </div>
      </form>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold tracking-tight wrap-anywhere">
            {product.name}
            {product.archived && (
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-600">
                Archived
              </span>
            )}
          </h1>
          {product.description && (
            <p className="mt-1 text-sm text-zinc-600 wrap-anywhere">
              {product.description}
            </p>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            disabled={pending !== null}
            onClick={() => {
              // Start from what is saved, not an abandoned earlier edit.
              setName(product.name);
              setDescription(product.description);
              setError(null);
              setEditing(true);
            }}
            className={secondaryButton}
          >
            Edit
          </button>
          <button
            type="button"
            disabled={pending !== null}
            onClick={() => patch({ archived: !product.archived }, "archive")}
            className={secondaryButton}
          >
            {pending === "archive"
              ? product.archived
                ? "Restoring…"
                : "Archiving…"
              : product.archived
                ? "Restore"
                : "Archive"}
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
      {product.archived && (
        <p className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-600">
          Archived products cannot be chosen for new requests, and their
          guidelines and templates are hidden from marketers. Existing requests
          keep it. Restore it to offer it again.
        </p>
      )}
    </div>
  );
}
