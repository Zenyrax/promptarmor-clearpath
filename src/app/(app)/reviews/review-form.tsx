"use client";

import {
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useRouter } from "next/navigation";
import type {
  AiCheckIssue,
  AiVerdict,
  Channel,
  ProductType,
} from "@/db/schema";
import type { Guideline } from "@/lib/guideline-types";
import { MAX_AFFILIATE_NAME_LENGTH } from "@/lib/affiliate";
import { CHANNEL_LABELS, PRODUCT_TYPE_LABELS } from "@/lib/labels";
import { todayIn } from "@/lib/needed-by";
import { findMissingRules, type CopyRule } from "@/lib/rule-matching";
import {
  ALLOWED_CONTENT_TYPES,
  MAX_FILES_PER_REQUEST,
  MAX_UPLOAD_BYTES,
  formatBytes,
  isAllowedContentType,
} from "@/lib/uploads";

/** What submitting the form does. */
export type FormTarget =
  /** Create a new asset and its first request. */
  | { kind: "create" }
  /** Add the next version after the rejected request `previousId`. */
  | { kind: "resubmit"; previousId: string; previousVersion: number }
  /** Save or send the existing draft `draftId`. */
  | { kind: "draft"; draftId: string; version: number };

/** Values to start the form with: a rejected version, or a saved draft. */
export type InitialValues = {
  title: string;
  productType: ProductType;
  /** Empty when starting from a template, which has no channel. */
  channel: Channel | "";
  affiliateName: string | null;
  /** The asset's launch date, "YYYY-MM-DD". */
  neededBy: string | null;
  copy: string;
  notes: string;
  files: { id: string; filename: string; sizeBytes: number }[];
};

/** A file in the form: already stored (kept), or newly chosen. */
type FileEntry =
  | { kind: "kept"; id: string; filename: string; sizeBytes: number }
  | { kind: "new"; file: File };

/** What the AI pre-check said about the content as it stands. */
type AiResult = {
  id: string;
  verdict: AiVerdict;
  summary: string;
  issues: AiCheckIssue[];
  skippedFiles: { filename: string; reason: string }[];
};

type SubmittedFile = { key: string; filename: string } | { fileId: string };

class SubmitError extends Error {}

async function readError(response: Response, fallback: string) {
  const body = await response.json().catch(() => null);
  return typeof body?.error === "string" ? body.error : fallback;
}

/** Gets a one-off upload URL from our API, then sends the file straight to storage. */
async function uploadFile(file: File) {
  const presign = await fetch("/api/uploads/presign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contentType: file.type, size: file.size }),
  });
  if (!presign.ok) {
    throw new SubmitError(
      await readError(presign, `Could not start uploading "${file.name}".`),
    );
  }
  const { key, url } = (await presign.json()) as { key: string; url: string };

  const put = await fetch(url, {
    method: "PUT",
    headers: { "Content-Type": file.type },
    body: file,
  }).catch(() => null);
  if (!put?.ok) {
    throw new SubmitError(`Uploading "${file.name}" failed. Try again.`);
  }
  return { key, filename: file.name };
}

/**
 * The submission form, used three ways (see FormTarget): a new request, the
 * next version of a rejected one, or an existing draft. Every mode can either
 * send for review or save as a draft only the author can see.
 *
 * The title and product type belong to the asset, so they can be edited only
 * while its first version has not been sent.
 */
type ReviewFormProps = {
  target: FormTarget;
  initial?: InitialValues;
  /** Compliance's required phrases, used to warn before submitting. */
  rules: Record<ProductType, CopyRule[]>;
  /** Compliance's guidance per product, shown while the marketer writes. */
  guidelines: Record<ProductType, Guideline[]>;
};

/**
 * Next.js keeps a page's state alive after you navigate away, so that coming
 * back restores what you were doing. That is right for a half-written request
 * but wrong once it has been submitted or saved: reopening the form would show
 * the content that was just sent. So after a successful submit this wrapper
 * waits until the page is hidden (to avoid the form visibly emptying while
 * the next page loads) and then remounts the fields from scratch.
 */
export function ReviewForm(props: ReviewFormProps) {
  const [instance, setInstance] = useState(0);
  const submitted = useRef(false);

  useLayoutEffect(() => {
    // Runs when the page is hidden by a navigation, and on unmount.
    return () => {
      if (submitted.current) {
        submitted.current = false;
        setInstance((current) => current + 1);
      }
    };
  }, []);

  return (
    <ReviewFormFields
      key={instance}
      {...props}
      onSubmitted={() => {
        submitted.current = true;
      }}
    />
  );
}

function ReviewFormFields({
  target,
  initial,
  rules,
  guidelines,
  onSubmitted,
}: ReviewFormProps & {
  /** Called once the request has been saved or sent, just before leaving. */
  onSubmitted: () => void;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const isResubmit = target.kind === "resubmit";
  const assetIsFixed =
    isResubmit || (target.kind === "draft" && target.version > 1);
  const [productType, setProductType] = useState<ProductType | "">(
    initial?.productType ?? "",
  );
  const [channel, setChannel] = useState<Channel | "">(
    initial?.channel ?? "",
  );
  const [affiliateName, setAffiliateName] = useState(
    initial?.affiliateName ?? "",
  );
  const [copy, setCopy] = useState(initial?.copy ?? "");
  // Set once the marketer has seen the warning and chosen to go ahead.
  const [acknowledged, setAcknowledged] = useState(false);
  const [warned, setWarned] = useState(false);
  // The AI's view of the content as it was last checked. Cleared on any edit,
  // because it no longer describes what is in the form.
  const [aiResult, setAiResult] = useState<AiResult | null>(null);
  // Files already sent to storage, so a second attempt does not upload again.
  const uploads = useRef(new Map<File, { key: string; filename: string }>());

  /** Any change to the content means it must be checked afresh. */
  function contentChanged() {
    setAcknowledged(false);
    setAiResult(null);
  }

  const applicableRules = productType ? rules[productType] : [];
  const missingRules = findMissingRules(copy, applicableRules);
  const aiUnlikely = aiResult?.verdict === "unlikely_to_pass";
  // Either kind of problem holds the first submit back behind a warning.
  const needsAttention = missingRules.length > 0 || aiUnlikely;
  const fileInput = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<FileEntry[]>(
    () => initial?.files.map((file) => ({ kind: "kept", ...file })) ?? [],
  );
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const busy = progress !== null;

  function onFilesChosen(event: ChangeEvent<HTMLInputElement>) {
    const chosen = Array.from(event.target.files ?? []);
    event.target.value = "";
    setError(null);

    const next = [...entries];
    for (const file of chosen) {
      if (!isAllowedContentType(file.type)) {
        setError(`"${file.name}" is not an image, PDF, or video we accept.`);
      } else if (file.size > MAX_UPLOAD_BYTES) {
        setError(`"${file.name}" is over ${formatBytes(MAX_UPLOAD_BYTES)}.`);
      } else if (file.size === 0) {
        setError(`"${file.name}" is empty.`);
      } else if (next.length >= MAX_FILES_PER_REQUEST) {
        setError(`A request can have at most ${MAX_FILES_PER_REQUEST} files.`);
        break;
      } else {
        next.push({ kind: "new", file });
      }
    }
    setEntries(next);
    contentChanged();
  }

  /** Sends any files not yet in storage, and returns the list to submit. */
  async function uploadFiles(): Promise<SubmittedFile[]> {
    const pending = entries.filter(
      (entry) => entry.kind === "new" && !uploads.current.has(entry.file),
    ).length;
    let started = 0;
    const files: SubmittedFile[] = [];
    for (const entry of entries) {
      if (entry.kind === "kept") {
        files.push({ fileId: entry.id });
        continue;
      }
      let uploaded = uploads.current.get(entry.file);
      if (!uploaded) {
        started += 1;
        setProgress(`Uploading file ${started} of ${pending}…`);
        uploaded = await uploadFile(entry.file);
        uploads.current.set(entry.file, uploaded);
      }
      files.push(uploaded);
    }
    return files;
  }

  /**
   * Asks the AI whether this is likely to pass review. Returns null when the
   * check cannot run: it is advisory, so an outage must not block submitting.
   */
  async function runAiCheck(files: SubmittedFile[]): Promise<AiResult | null> {
    if (!productType || !channel) return null;
    const data = new FormData(form.current!);
    try {
      const response = await fetch("/api/ai-checks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productType,
          channel,
          affiliateName:
            channel === "affiliate" ? affiliateName.trim() : undefined,
          copy: copy.trim(),
          notes: data.get("notes"),
          files,
          // Where any kept files live: the draft, or the rejected version.
          sourceRequestId:
            target.kind === "draft"
              ? target.draftId
              : target.kind === "resubmit"
                ? target.previousId
                : undefined,
        }),
      });
      if (!response.ok) return null;
      return (await response.json()) as AiResult;
    } catch {
      return null;
    }
  }

  /** Saves the request as a draft, or sends it for review. */
  async function save(
    files: SubmittedFile[],
    asDraft: boolean,
    aiCheckId?: string,
  ) {
    const data = new FormData(form.current!);
    setProgress(asDraft ? "Saving draft…" : "Submitting…");
    const content = {
      // The launch date belongs to the asset but can change on any version.
      neededBy: data.get("neededBy") || undefined,
      copy: copy.trim(),
      notes: data.get("notes"),
      files,
      aiCheckId,
    };
    const asset = assetIsFixed
      ? {}
      : {
          title: data.get("title"),
          productType,
          channel,
          affiliateName:
            channel === "affiliate" ? affiliateName.trim() : undefined,
        };

    let url: string;
    let method = "POST";
    let body: Record<string, unknown>;
    if (target.kind === "create") {
      url = "/api/reviews";
      body = { ...asset, ...content, draft: asDraft };
    } else if (target.kind === "resubmit") {
      url = `/api/reviews/${target.previousId}/resubmit`;
      body = { ...content, draft: asDraft };
    } else {
      url = `/api/reviews/${target.draftId}`;
      method = "PATCH";
      body = { ...asset, ...content, submit: !asDraft };
    }

    const response = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new SubmitError(
        await readError(
          response,
          asDraft ? "Could not save the draft." : "Could not submit the request.",
        ),
      );
    }

    const { id } = (await response.json()) as { id: string };
    onSubmitted();
    router.push(`/reviews/${id}`);
    // Stay in the busy state while the detail page loads.
  }

  function showFailure(err: unknown) {
    setError(
      err instanceof SubmitError
        ? err.message
        : "Something went wrong. Try again.",
    );
    setProgress(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!copy.trim() && entries.length === 0) {
      setError("Add copy or at least one file to review.");
      return;
    }
    setError(null);

    try {
      const files = await uploadFiles();

      // Unless the marketer has already seen the warning for this exact
      // content and chosen to go ahead, check it first. If a required phrase
      // is missing or the AI thinks it is unlikely to pass, stop and show
      // why. They can then fix it (which triggers a fresh check on the next
      // submit) or submit again to send it as it is.
      let check = aiResult;
      if (!acknowledged) {
        setProgress("Running automated review…");
        check = await runAiCheck(files);
        setAiResult(check);
        if (missingRules.length > 0 || check?.verdict === "unlikely_to_pass") {
          setWarned(true);
          setAcknowledged(true);
          setProgress(null);
          return;
        }
      }

      await save(files, false, check?.id);
    } catch (err) {
      showFailure(err);
    }
  }

  /** A draft may be incomplete, but it needs a title and product to be found again. */
  async function onSaveDraft() {
    if (!assetIsFixed) {
      const title = String(new FormData(form.current!).get("title") ?? "");
      if (!title.trim() || !productType || !channel) {
        setError(
          "Add a title and choose a product type and channel to save a draft.",
        );
        return;
      }
      if (channel === "affiliate" && !affiliateName.trim()) {
        setError("Name the affiliate partner to save a draft.");
        return;
      }
    }
    setError(null);
    try {
      // Drafts are not checked: the check runs when the draft is submitted.
      await save(await uploadFiles(), true);
    } catch (err) {
      showFailure(err);
    }
  }

  const fieldClass =
    "mt-1 block w-full rounded-md border border-zinc-300 bg-white px-3 py-2 text-sm shadow-xs outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600";

  return (
    <form ref={form} onSubmit={onSubmit} className="mt-6 space-y-6">
      {assetIsFixed && initial ? (
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 rounded-lg border border-zinc-200 bg-white p-4 text-sm">
          <dt className="text-zinc-600">Title</dt>
          <dd className="font-medium wrap-anywhere">{initial.title}</dd>
          <dt className="text-zinc-600">Product type</dt>
          <dd>{PRODUCT_TYPE_LABELS[initial.productType]}</dd>
          {initial.channel && (
            <>
              <dt className="text-zinc-600">Channel</dt>
              <dd>{CHANNEL_LABELS[initial.channel]}</dd>
            </>
          )}
          {initial.channel === "affiliate" && initial.affiliateName && (
            <>
              <dt className="text-zinc-600">Affiliate</dt>
              <dd className="wrap-anywhere">{initial.affiliateName}</dd>
            </>
          )}
        </dl>
      ) : (
        <>
          <div>
            <label htmlFor="title" className="text-sm font-medium">
              Title
            </label>
            <input
              id="title"
              name="title"
              required
              maxLength={200}
              defaultValue={initial?.title}
              placeholder="Spring savings campaign – email banner"
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="productType" className="text-sm font-medium">
              Product type
            </label>
            <select
              id="productType"
              name="productType"
              required
              value={productType}
              onChange={(event) => {
                setProductType(event.target.value as ProductType);
                contentChanged();
                setWarned(false);
              }}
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
            <label htmlFor="channel" className="text-sm font-medium">
              Channel
            </label>
            <p className="text-sm text-zinc-600">
              Where this will be published.
            </p>
            <select
              id="channel"
              name="channel"
              required
              value={channel}
              onChange={(event) => {
                setChannel(event.target.value as Channel);
                contentChanged();
                setWarned(false);
              }}
              className={fieldClass}
            >
              <option value="" disabled>
                Select a channel
              </option>
              {Object.entries(CHANNEL_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          {channel === "affiliate" && (
            <div>
              <label htmlFor="affiliateName" className="text-sm font-medium">
                Affiliate partner
              </label>
              <p className="text-sm text-zinc-600">
                The company or person who will publish this.
              </p>
              <input
                id="affiliateName"
                name="affiliateName"
                required
                maxLength={MAX_AFFILIATE_NAME_LENGTH}
                value={affiliateName}
                onChange={(event) => {
                  setAffiliateName(event.target.value);
                  contentChanged();
                }}
                placeholder="CardCompare"
                className={fieldClass}
              />
            </div>
          )}
        </>
      )}

      <NeededByField
        defaultValue={initial?.neededBy ?? undefined}
        className={fieldClass}
      />

      <div>
        <span className="text-sm font-medium">Media</span>
        <p className="text-sm text-zinc-600">
          {isResubmit
            ? "Files from the rejected version are kept unless you remove them."
            : "Images, PDFs, or video."}
        </p>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ALLOWED_CONTENT_TYPES.join(",")}
          onChange={onFilesChosen}
          className="sr-only"
          aria-label="Add media files"
          tabIndex={-1}
        />
        {entries.length > 0 && (
          <ul className="mt-2 divide-y divide-zinc-100 rounded-md border border-zinc-200 bg-white text-sm">
            {entries.map((entry, index) => {
              const name =
                entry.kind === "kept" ? entry.filename : entry.file.name;
              const size =
                entry.kind === "kept" ? entry.sizeBytes : entry.file.size;
              return (
                <li
                  key={
                    entry.kind === "kept"
                      ? entry.id
                      : `${name}-${size}-${entry.file.lastModified}-${index}`
                  }
                  className="flex items-center justify-between gap-3 px-3 py-2"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="truncate">{name}</span>
                    {target.kind !== "create" && (
                      <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs text-zinc-600">
                        {entry.kind === "new"
                          ? "New"
                          : target.kind === "resubmit"
                            ? `From version ${target.previousVersion}`
                            : "Saved"}
                      </span>
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-3 text-zinc-600">
                    {formatBytes(size)}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEntries(entries.filter((_, i) => i !== index));
                        contentChanged();
                      }}
                      className="text-zinc-600 underline-offset-2 hover:text-red-700 hover:underline disabled:opacity-50"
                      aria-label={`Remove ${name}`}
                    >
                      Remove
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        <button
          type="button"
          disabled={busy || entries.length >= MAX_FILES_PER_REQUEST}
          onClick={() => fileInput.current?.click()}
          className="mt-2 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-brand-50 disabled:opacity-50"
        >
          {entries.length === 0 ? "Choose files" : "Add more files"}
        </button>
      </div>

      <div>
        <label htmlFor="copy" className="text-sm font-medium">
          Copy
        </label>
        <p className="text-sm text-zinc-600">
          The exact wording customers will see.
        </p>
        <textarea
          id="copy"
          name="copy"
          rows={8}
          maxLength={50000}
          value={copy}
          onChange={(event) => {
            setCopy(event.target.value);
            contentChanged();
          }}
          className={fieldClass}
        />
        <CopyChecks
          rules={applicableRules}
          missing={missingRules}
          productLabel={productType ? PRODUCT_TYPE_LABELS[productType] : null}
        />
        {productType && guidelines[productType].length > 0 && (
          <div className="mt-2 rounded-lg border border-brand-200 bg-brand-50 p-4 text-sm">
            <p className="font-semibold text-brand-900">
              Compliance guidelines for{" "}
              {PRODUCT_TYPE_LABELS[productType].toLowerCase()} material
            </p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-zinc-800">
              {guidelines[productType].map((guideline) => (
                <li key={guideline.id} className="whitespace-pre-wrap wrap-anywhere">
                  {guideline.text}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div>
        <label htmlFor="notes" className="text-sm font-medium">
          Notes for compliance
        </label>
        <p className="text-sm text-zinc-600">
          {assetIsFixed
            ? "Say what you changed in response to the rejection."
            : "Audience, placement, or anything else worth knowing."}
        </p>
        <textarea
          id="notes"
          name="notes"
          rows={4}
          maxLength={10000}
          defaultValue={initial?.notes}
          // The automated review reads the notes too, so a change means it
          // must run again.
          onChange={contentChanged}
          className={fieldClass}
        />
      </div>

      {warned && needsAttention && (
        <div
          role="alert"
          className="space-y-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
        >
          <p className="font-semibold">
            This is unlikely to pass compliance review as it stands.
          </p>

          {aiUnlikely && aiResult && (
            <div>
              <p className="font-medium">AI pre-check</p>
              <p className="mt-0.5">{aiResult.summary}</p>
              <ul className="mt-2 space-y-3">
                {aiResult.issues.map((issue, index) => (
                  <li
                    key={index}
                    className="rounded-md border border-amber-200 bg-white p-3 text-zinc-900"
                  >
                    <p className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`rounded-full px-2 py-0.5 font-medium ${
                          issue.severity === "blocking"
                            ? "bg-red-100 text-red-800"
                            : "bg-zinc-100 text-zinc-700"
                        }`}
                      >
                        {issue.severity === "blocking"
                          ? "Likely to be rejected"
                          : "Suggestion"}
                      </span>
                      <span className="text-zinc-500 wrap-anywhere">
                        {issue.source === "copy" ? "In the copy" : issue.source}
                      </span>
                    </p>
                    {issue.quote && (
                      <p className="mt-2 border-l-2 border-zinc-300 pl-2 text-zinc-700 italic wrap-anywhere">
                        “{issue.quote}”
                      </p>
                    )}
                    <p className="mt-2 wrap-anywhere">{issue.problem}</p>
                    {issue.suggestion && (
                      <p className="mt-1 text-zinc-700 wrap-anywhere">
                        <span className="font-medium">Suggested fix:</span>{" "}
                        {issue.suggestion}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
              {aiResult.skippedFiles.length > 0 && (
                <p className="mt-2 text-xs">
                  Not checked by the AI:{" "}
                  {aiResult.skippedFiles
                    .map((file) => file.filename)
                    .join(", ")}
                  .
                </p>
              )}
            </div>
          )}

          {missingRules.length > 0 && (
            <div>
              <p className="font-medium">
                {missingRules.length === 1
                  ? "A required phrase is missing"
                  : `${missingRules.length} required phrases are missing`}
              </p>
              <ul className="mt-1 list-disc pl-5">
                {missingRules.map((rule) => (
                  <li key={rule.id} className="wrap-anywhere">
                    “{rule.phrase}”
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p>
            Make changes and submit again for a fresh check, or submit anyway
            and explain why in the notes. A compliance reviewer makes the
            final decision either way.
          </p>
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={busy}
          className="rounded-md bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-50"
        >
          {progress ??
            (warned && acknowledged && needsAttention
              ? "Submit anyway"
              : assetIsFixed
                ? "Resubmit for review"
                : "Submit for review")}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onSaveDraft}
          className="rounded-md border border-zinc-300 bg-white px-4 py-2 text-sm font-medium hover:bg-brand-50 disabled:opacity-50"
        >
          Save as draft
        </button>
        <p className="text-sm text-zinc-600">
          Drafts are visible only to you until you submit.
        </p>
      </div>
    </form>
  );
}

/** Live list of compliance's required phrases and whether the copy has each. */
function CopyChecks({
  rules,
  missing,
  productLabel,
}: {
  rules: CopyRule[];
  missing: CopyRule[];
  productLabel: string | null;
}) {
  if (rules.length === 0) return null;
  const missingIds = new Set(missing.map((rule) => rule.id));

  return (
    <div className="mt-2 rounded-md border border-zinc-200 bg-white p-3 text-sm">
      <p className="font-medium">
        Required for {productLabel ?? "this product"}
        <span className="ml-2 font-normal text-zinc-500">
          {rules.length - missing.length} of {rules.length} found
        </span>
      </p>
      <ul className="mt-1 space-y-1">
        {rules.map((rule) => {
          const isMissing = missingIds.has(rule.id);
          return (
            <li key={rule.id} className="flex gap-2">
              <span
                aria-hidden="true"
                className={isMissing ? "text-amber-700" : "text-emerald-700"}
              >
                {isMissing ? "!" : "✓"}
              </span>
              <span className="min-w-0 wrap-anywhere">
                <span className={isMissing ? "font-medium" : "text-zinc-600"}>
                  “{rule.phrase}”
                </span>
                <span className="sr-only">
                  {isMissing ? " is missing" : " is present"}
                </span>
                {isMissing && rule.description && (
                  <span className="block text-zinc-600">
                    {rule.description}
                  </span>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * The launch date. Uncontrolled, and read from the form when saving. Required
 * to submit (a draft may leave it empty), and cannot be in the past by the
 * browser's own calendar.
 */
function NeededByField({
  defaultValue,
  className,
}: {
  defaultValue?: string;
  className: string;
}) {
  return (
    <div>
      <label htmlFor="neededBy" className="text-sm font-medium">
        Needed by
      </label>
      <p className="text-sm text-zinc-600">The date this goes live.</p>
      <input
        id="neededBy"
        name="neededBy"
        type="date"
        required
        // The server cannot know the browser's date, so the minimum is set
        // once the field is in the page.
        ref={(input) => {
          if (input) input.min = todayIn();
        }}
        defaultValue={defaultValue}
        className={`${className} max-w-48`}
      />
    </div>
  );
}
