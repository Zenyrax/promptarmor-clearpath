"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PRODUCT_TYPE_LABELS } from "@/lib/labels";
import {
  MAX_PHRASE_LENGTH,
  MAX_RULE_DESCRIPTION_LENGTH,
  type CopyRule,
} from "@/lib/rule-matching";

async function readError(response: Response) {
  const body = await response.json().catch(() => null);
  return typeof body?.error === "string"
    ? body.error
    : "Something went wrong. Try again.";
}

const fieldClass =
  "mt-1 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-xs outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

export function AddRuleForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Controlled, so what was typed survives a failed save and is cleared only
  // after a successful one. The product stays selected for adding several.
  // This form uses onSubmit rather than a form action because React resets a
  // form's fields in the page after an action, which would leave the product
  // dropdown showing a different value from the one held here.
  const [productType, setProductType] = useState("");
  const [phrase, setPhrase] = useState("");
  const [description, setDescription] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/rules", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productType, phrase, description }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setPhrase("");
      setDescription("");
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
      <h2 className="text-sm font-semibold">Add a required phrase</h2>
      <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
        <div>
          <label htmlFor="rule-product" className="text-sm font-medium">
            Product type
          </label>
          <select
            id="rule-product"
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
          <label htmlFor="rule-phrase" className="text-sm font-medium">
            Copy must contain
          </label>
          <input
            id="rule-phrase"
            required
            maxLength={MAX_PHRASE_LENGTH}
            value={phrase}
            onChange={(event) => setPhrase(event.target.value)}
            placeholder="Terms and conditions apply"
            className={fieldClass}
          />
        </div>
      </div>
      <div>
        <label htmlFor="rule-description" className="text-sm font-medium">
          Explanation for marketers{" "}
          <span className="font-normal text-zinc-500">(optional)</span>
        </label>
        <input
          id="rule-description"
          maxLength={MAX_RULE_DESCRIPTION_LENGTH}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Why this wording is required"
          className={fieldClass}
        />
      </div>
      <p className="text-sm text-zinc-600">
        Matching ignores capitalisation and line breaks.
      </p>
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
        {pending ? "Adding…" : "Add rule"}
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

/** One rule in the list: shown as text, or as an inline form while editing. */
export function RuleItem({ rule }: { rule: CopyRule }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState<"save" | "remove" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phrase, setPhrase] = useState(rule.phrase);
  const [description, setDescription] = useState(rule.description);

  function startEditing() {
    // Start from what is saved now, not from an abandoned earlier edit.
    setPhrase(rule.phrase);
    setDescription(rule.description);
    setError(null);
    setEditing(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending("save");
    setError(null);
    try {
      const response = await fetch(`/api/rules/${rule.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phrase, description }),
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
      const response = await fetch(`/api/rules/${rule.id}`, {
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

  const quietButton =
    "rounded-md px-2 py-1 text-sm text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50";

  if (editing) {
    return (
      <li className="px-4 py-3 text-sm">
        <form onSubmit={save} className="space-y-3">
          <div>
            <label
              htmlFor={`rule-phrase-${rule.id}`}
              className="text-sm font-medium"
            >
              Copy must contain
            </label>
            <input
              id={`rule-phrase-${rule.id}`}
              required
              autoFocus
              maxLength={MAX_PHRASE_LENGTH}
              value={phrase}
              onChange={(event) => setPhrase(event.target.value)}
              className={fieldClass}
            />
          </div>
          <div>
            <label
              htmlFor={`rule-description-${rule.id}`}
              className="text-sm font-medium"
            >
              Explanation for marketers{" "}
              <span className="font-normal text-zinc-500">(optional)</span>
            </label>
            <input
              id={`rule-description-${rule.id}`}
              maxLength={MAX_RULE_DESCRIPTION_LENGTH}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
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
              className={quietButton}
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
        <p className="font-medium wrap-anywhere">
          Must contain “{rule.phrase}”
        </p>
        {rule.description && (
          <p className="mt-0.5 text-zinc-600 wrap-anywhere">
            {rule.description}
          </p>
        )}
        {error && (
          <p role="alert" className="mt-1 text-xs text-red-700">
            {error}
          </p>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          disabled={pending !== null}
          onClick={startEditing}
          aria-label={`Edit the rule requiring “${rule.phrase}”`}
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
          aria-label={`Remove the rule requiring “${rule.phrase}”`}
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
    </li>
  );
}
