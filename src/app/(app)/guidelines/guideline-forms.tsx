"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  MAX_GUIDELINE_LENGTH,
  type Guideline,
} from "@/lib/guideline-types";
import { PRODUCT_TYPE_LABELS } from "@/lib/labels";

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

export function AddGuidelineForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The product stays selected after saving, for adding several in a row.
  const [productType, setProductType] = useState("");
  const [text, setText] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/guidelines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productType, text }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setText("");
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
      <h2 className="text-sm font-semibold">Add a guideline</h2>
      <div className="sm:max-w-xs">
        <label htmlFor="guideline-product" className="text-sm font-medium">
          Product type
        </label>
        <select
          id="guideline-product"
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
        <label htmlFor="guideline-text" className="text-sm font-medium">
          Guideline
        </label>
        <p className="text-sm text-zinc-600">
          Write it the way you would explain it to a marketer. It does not
          need exact wording to match.
        </p>
        <textarea
          id="guideline-text"
          required
          rows={3}
          maxLength={MAX_GUIDELINE_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="If the copy quotes a rate, state it as an APR and say how long any introductory rate lasts."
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
        {pending ? "Adding…" : "Add guideline"}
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
 * One guideline in the list. Reviewers get edit and remove buttons, and
 * editing turns the row into an inline form; marketers just read it.
 */
export function GuidelineItem({
  guideline,
  canManage,
}: {
  guideline: Guideline;
  canManage: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState(guideline.text);

  function startEditing() {
    // Start from what is saved now, not from an abandoned earlier edit.
    setText(guideline.text);
    setError(null);
    setEditing(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending("save");
    setError(null);
    try {
      const response = await fetch(`/api/guidelines/${guideline.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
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
      const response = await fetch(`/api/guidelines/${guideline.id}`, {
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
      <li className="px-4 py-3 text-sm">
        <form onSubmit={save} className="space-y-3">
          <label
            htmlFor={`guideline-${guideline.id}`}
            className="text-sm font-medium"
          >
            Guideline
          </label>
          <textarea
            id={`guideline-${guideline.id}`}
            required
            autoFocus
            // Start typing at the end of the existing text, not the beginning.
            onFocus={(event) => {
              const end = event.currentTarget.value.length;
              event.currentTarget.setSelectionRange(end, end);
            }}
            rows={3}
            maxLength={MAX_GUIDELINE_LENGTH}
            value={text}
            onChange={(event) => setText(event.target.value)}
            className={fieldClass}
          />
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
    <li className="flex items-start justify-between gap-4 px-4 py-3 text-sm">
      <div className="min-w-0">
        <p className="leading-6 whitespace-pre-wrap wrap-anywhere">
          {guideline.text}
        </p>
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-700">
            {error}
          </p>
        )}
      </div>
      {canManage && (
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={pending !== null}
            onClick={startEditing}
            aria-label={`Edit the guideline: ${guideline.text}`}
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
            aria-label={`Remove the guideline: ${guideline.text}`}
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
        </div>
      )}
    </li>
  );
}
