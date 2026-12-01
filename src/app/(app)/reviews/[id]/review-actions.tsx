"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

// These buttons live in <form action={fn}> rather than using onClick. The
// page is visible a moment before its JavaScript is ready, and a plain
// onClick pressed in that gap is silently lost. React records a form
// submitted in that gap and runs its action as soon as the page is ready, so
// an early click still goes through.

/**
 * Calls a workflow endpoint, then re-renders the page from the server. A 409
 * means someone else changed the request first, so the page is refreshed in
 * that case too and shows the current state.
 */
function useWorkflowAction() {
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run(name: string, path: string, init: RequestInit) {
    setPending(name);
    setError(null);
    try {
      const response = await fetch(path, init);
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setError(
          typeof body?.error === "string"
            ? body.error
            : "Something went wrong. Try again.",
        );
        if (response.status !== 409 && response.status !== 404) return false;
      }
      router.refresh();
      return response.ok;
    } catch {
      setError("Could not reach the server. Try again.");
      return false;
    } finally {
      setPending(null);
    }
  }

  return { pending, error, setError, run };
}

const primaryButton =
  "rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-50";

function ErrorMessage({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-red-700">
      {error}
    </p>
  );
}

export function ClaimButton({ reviewId }: { reviewId: string }) {
  const { pending, error, run } = useWorkflowAction();

  return (
    <form
      action={async () => {
        await run("claim", `/api/reviews/${reviewId}/claim`, {
          method: "POST",
        });
      }}
      className="space-y-2"
    >
      <button
        type="submit"
        disabled={pending !== null}
        className={primaryButton}
      >
        {pending ? "Claiming…" : "Claim to review"}
      </button>
      <ErrorMessage error={error} />
    </form>
  );
}

const secondaryButton =
  "rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-brand-50 disabled:opacity-50";

/**
 * For another reviewer: take over a claim someone else holds, after
 * confirming, since they lose it and any unsaved notes.
 */
export function TakeOverButton({
  reviewId,
  fromReviewerId,
  fromReviewer,
}: {
  reviewId: string;
  fromReviewerId: string;
  fromReviewer: string;
}) {
  const { pending, error, run } = useWorkflowAction();
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className={secondaryButton}
      >
        Take over
      </button>
    );
  }

  return (
    <form
      action={async () => {
        await run("takeOver", `/api/reviews/${reviewId}/take-over`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fromReviewerId }),
        });
      }}
      className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3"
    >
      <p className="text-sm text-amber-900">
        Take this over from {fromReviewer}? They will be notified, and any notes
        they have not sent will be discarded.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending !== null}
          className={primaryButton}
        >
          {pending ? "Taking over…" : "Take over"}
        </button>
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => setConfirming(false)}
          className={secondaryButton}
        >
          Cancel
        </button>
      </div>
      <ErrorMessage error={error} />
    </form>
  );
}

/** For the marketer: take an unclaimed request back out of the review queue. */
export function ReturnToDraftButton({ reviewId }: { reviewId: string }) {
  const { pending, error, run } = useWorkflowAction();

  return (
    <form
      action={async () => {
        await run("return", `/api/reviews/${reviewId}/return-to-draft`, {
          method: "POST",
        });
      }}
      className="space-y-2 text-right"
    >
      <button
        type="submit"
        disabled={pending !== null}
        className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-brand-50 disabled:opacity-50"
      >
        {pending ? "Returning…" : "Return to draft"}
      </button>
      <ErrorMessage error={error} />
    </form>
  );
}

export function DecisionForm({
  reviewId,
  savedNotes,
}: {
  reviewId: string;
  /** Notes this reviewer saved earlier without deciding. */
  savedNotes: string;
}) {
  const { pending, error, setError, run } = useWorkflowAction();
  // React resets a form to its default values once its action finishes.
  // Remembering what was typed as the default keeps the reviewer's notes in
  // the box afterwards, whether the action saved a draft or failed.
  const [lastNotes, setLastNotes] = useState(savedNotes);
  // Shown after "Save draft" until the notes are edited again.
  const [draftSaved, setDraftSaved] = useState(false);
  const busy = pending !== null;

  // `intent` is the name/value of whichever button submitted the form.
  async function submit(formData: FormData) {
    const intent = formData.get("intent");
    const notes = String(formData.get("notes") ?? "");
    setLastNotes(notes);
    setDraftSaved(false);

    if (intent === "save") {
      const saved = await run("save", `/api/reviews/${reviewId}/draft-notes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes }),
      });
      setDraftSaved(saved);
      return;
    }

    if (intent === "release") {
      await run("release", `/api/reviews/${reviewId}/claim`, {
        method: "DELETE",
      });
      return;
    }
    if (
      intent !== "approved" &&
      intent !== "approvedWithEdits" &&
      intent !== "rejected"
    ) {
      return;
    }

    const trimmed = notes.trim();
    if (intent === "rejected" && !trimmed) {
      setError("Add notes explaining why this is rejected.");
      return;
    }
    if (intent === "approvedWithEdits" && !trimmed) {
      setError("List the edits the marketer must make before publishing.");
      return;
    }

    await run(intent, `/api/reviews/${reviewId}/decision`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        decision: intent === "rejected" ? "rejected" : "approved",
        notes: trimmed,
        requiredEdits: intent === "approvedWithEdits",
      }),
    });
  }

  return (
    <form action={submit} className="space-y-3">
      <div>
        <label htmlFor="decision-notes" className="text-sm font-medium">
          Decision notes
        </label>
        <p className="text-sm text-zinc-600">
          Required to reject or to approve with edits (list the edits), optional
          to approve.
        </p>
        <textarea
          id="decision-notes"
          name="notes"
          defaultValue={lastNotes}
          onInput={() => setDraftSaved(false)}
          rows={4}
          maxLength={10000}
          disabled={busy}
          className="mt-1 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-xs outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
        />
      </div>

      <ErrorMessage error={error} />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          name="intent"
          value="approved"
          disabled={busy}
          className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
        >
          {pending === "approved" ? "Approving…" : "Approve"}
        </button>
        <button
          type="submit"
          name="intent"
          value="approvedWithEdits"
          disabled={busy}
          title="Approve on condition that the edits in the notes are made before publishing, without another review"
          className="rounded-md border border-emerald-700 bg-white px-3 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-50 disabled:opacity-50"
        >
          {pending === "approvedWithEdits"
            ? "Approving…"
            : "Approve with edits"}
        </button>
        <button
          type="submit"
          name="intent"
          value="rejected"
          disabled={busy}
          className="rounded-md bg-red-700 px-3 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
        >
          {pending === "rejected" ? "Rejecting…" : "Reject"}
        </button>
        <button
          type="submit"
          name="intent"
          value="save"
          disabled={busy}
          className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm font-medium hover:bg-brand-50 disabled:opacity-50"
        >
          {pending === "save" ? "Saving…" : "Save draft"}
        </button>
        {draftSaved && (
          <span role="status" className="text-sm text-emerald-700">
            Draft saved
          </span>
        )}
        <button
          type="submit"
          name="intent"
          value="release"
          disabled={busy}
          className="ml-auto rounded-md px-3 py-2 text-sm text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
        >
          {pending === "release" ? "Releasing…" : "Release claim"}
        </button>
      </div>
    </form>
  );
}
