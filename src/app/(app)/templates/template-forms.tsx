"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PRODUCT_TYPE_LABELS } from "@/lib/labels";
import {
  MAX_TEMPLATE_BODY_LENGTH,
  MAX_TEMPLATE_NAME_LENGTH,
  type Template,
} from "@/lib/template-types";

// These forms use onSubmit rather than a form action. React resets a form's
// fields in the page after an action, which leaves a controlled dropdown
// showing a different value from the one held in state.

async function readError(response: Response) {
  const body = await response.json().catch(() => null);
  return typeof body?.error === "string"
    ? body.error
    : "Something went wrong. Try again.";
}

const fieldClass =
  "mt-1 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-xs outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

export function AddTemplateForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The product stays selected after saving, for adding several in a row.
  const [productType, setProductType] = useState("");
  const [name, setName] = useState("");
  const [body, setBody] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/templates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productType, name, body }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setName("");
      setBody("");
      router.refresh();
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="mt-6 space-y-4 rounded-lg border border-zinc-200 bg-white p-4"
    >
      <h2 className="text-sm font-semibold">Add a template</h2>
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <div>
          <label htmlFor="template-product" className="text-sm font-medium">
            Product type
          </label>
          <select
            id="template-product"
            required
            value={productType}
            onChange={(event) => setProductType(event.target.value)}
            className={fieldClass}
          >
            <option value="" disabled>
              Select a product
            </option>
            {Object.entries(PRODUCT_TYPE_LABELS).map(([type, label]) => (
              <option key={type} value={type}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="template-name" className="text-sm font-medium">
            Name
          </label>
          <input
            id="template-name"
            required
            maxLength={MAX_TEMPLATE_NAME_LENGTH}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Introductory rate offer"
            className={fieldClass}
          />
        </div>
      </div>
      <div>
        <label htmlFor="template-body" className="text-sm font-medium">
          Template copy
        </label>
        <p className="text-sm text-zinc-600">
          Use [square brackets] for the parts a marketer should fill in, such
          as [rate] or [end date].
        </p>
        <textarea
          id="template-body"
          required
          rows={6}
          maxLength={MAX_TEMPLATE_BODY_LENGTH}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          className={fieldClass}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-50"
      >
        {pending ? "Adding…" : "Add template"}
      </button>
    </form>
  );
}

const iconButton =
  "flex size-8 items-center justify-center rounded-md text-zinc-500 disabled:opacity-50";

const iconProps = {
  className: "size-4",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/**
 * One template. Marketers get a button to start a request from it; reviewers
 * get edit and remove buttons, and editing turns the card into a form.
 */
export function TemplateItem({
  template,
  canManage,
  canUse,
}: {
  template: Template;
  canManage: boolean;
  canUse: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState(template.name);
  const [body, setBody] = useState(template.body);

  function startEditing() {
    // Start from what is saved now, not from an abandoned earlier edit.
    setName(template.name);
    setBody(template.body);
    setError(null);
    setEditing(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending("save");
    setError(null);
    try {
      const response = await fetch(`/api/templates/${template.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, body }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setEditing(false);
      router.refresh();
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setPending(null);
    }
  }

  async function remove() {
    setPending("remove");
    setError(null);
    try {
      const response = await fetch(`/api/templates/${template.id}`, {
        method: "DELETE",
      });
      // 404 means someone else already removed it: just refresh the list.
      if (!response.ok && response.status !== 404) {
        setError(await readError(response));
        return;
      }
      router.refresh();
    } catch {
      setError("Could not reach the server. Try again.");
    } finally {
      setPending(null);
    }
  }

  if (editing) {
    return (
      <li className="rounded-lg border border-zinc-200 bg-white p-4 text-sm">
        <form onSubmit={save} className="space-y-3">
          <div>
            <label
              htmlFor={`template-name-${template.id}`}
              className="text-sm font-medium"
            >
              Name
            </label>
            <input
              id={`template-name-${template.id}`}
              required
              autoFocus
              maxLength={MAX_TEMPLATE_NAME_LENGTH}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label
              htmlFor={`template-body-${template.id}`}
              className="text-sm font-medium"
            >
              Template copy
            </label>
            <textarea
              id={`template-body-${template.id}`}
              required
              rows={6}
              maxLength={MAX_TEMPLATE_BODY_LENGTH}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              className={fieldClass}
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-red-700">
              {error}
            </p>
          )}
          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={pending !== null}
              className="rounded-md bg-brand-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-50"
            >
              {pending === "save" ? "Saving…" : "Save"}
            </button>
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => setEditing(false)}
              className="rounded-md px-2 py-1 text-sm text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="rounded-lg border border-zinc-200 bg-white p-4 text-sm">
      <div className="flex items-start justify-between gap-4">
        <h3 className="min-w-0 font-semibold wrap-anywhere">{template.name}</h3>
        <div className="flex shrink-0 items-center gap-1">
          {canUse && (
            <Link
              href={`/reviews/new?template=${template.id}`}
              className="rounded-md bg-brand-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-800"
            >
              Use template
            </Link>
          )}
          {canManage && (
            <>
              <button
                type="button"
                disabled={pending !== null}
                onClick={startEditing}
                aria-label={`Edit the template “${template.name}”`}
                title="Edit"
                className={`${iconButton} hover:bg-zinc-100 hover:text-zinc-900`}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" {...iconProps}>
                  <path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z" />
                  <path d="m14.5 7.5 3 3" />
                </svg>
              </button>
              <button
                type="button"
                disabled={pending !== null}
                onClick={remove}
                aria-label={`Remove the template “${template.name}”`}
                title={pending === "remove" ? "Removing…" : "Remove"}
                className={`${iconButton} hover:bg-red-50 hover:text-red-700`}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true" {...iconProps}>
                  <path d="M4 7h16" />
                  <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                  <path d="M6.5 7l.8 11.2a2 2 0 0 0 2 1.8h5.4a2 2 0 0 0 2-1.8L17.5 7" />
                  <path d="M10 11v5M14 11v5" />
                </svg>
              </button>
            </>
          )}
        </div>
      </div>
      <p className="mt-2 rounded-md bg-zinc-50 p-3 leading-6 whitespace-pre-wrap text-zinc-800 wrap-anywhere">
        {template.body}
      </p>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {error}
        </p>
      )}
    </li>
  );
}
