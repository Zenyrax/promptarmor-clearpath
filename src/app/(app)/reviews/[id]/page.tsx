import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { DateTime } from "@/components/date-time";
import { NeededBy } from "@/components/needed-by";
import { StatusBadge } from "@/components/status-badge";
import { requireUser } from "@/lib/auth";
import { listRulesFor } from "@/lib/copy-rules";
import { CHANNEL_LABELS, PRODUCT_TYPE_LABELS } from "@/lib/labels";
import { StorageNotConfiguredError, presignDownload } from "@/lib/r2";
import {
  getComparisonBase,
  getReview,
  type ReviewDetail,
} from "@/lib/reviews";
import { findMissingRules } from "@/lib/rule-matching";
import { formatBytes } from "@/lib/uploads";
import { ReturnToDraftButton } from "./review-actions";
import { ReviewPanel } from "./review-panel";
import { VersionChanges } from "./version-changes";

export const metadata: Metadata = { title: "Review request" };

type Params = Promise<{ id: string }>;
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function ReviewPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <div className="mx-auto max-w-3xl">
      <Link
        href="/reviews"
        className="text-sm text-zinc-600 underline-offset-2 hover:underline"
      >
        ← Back to requests
      </Link>
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <ReviewDetails params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ReviewDetails({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const user = await requireUser();

  const id = z.uuid().safeParse((await params).id);
  const review = id.success ? await getReview(id.data, user) : null;
  if (!review) notFound();

  // ?compare=<id> picks the earlier version to show changes against.
  const compare = z.uuid().safeParse((await searchParams).compare);
  const [files, rules, base] = await Promise.all([
    withDownloadUrls(review.files),
    listRulesFor(review.productType),
    getComparisonBase(review, compare.success ? compare.data : undefined),
  ]);
  const missingRuleIds = new Set(
    findMissingRules(review.copy, rules).map((rule) => rule.id),
  );
  const storageMissing = files.some((file) => file.url === null);

  return (
    <article className="mt-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight wrap-anywhere">
          {review.title}
        </h1>
        <StatusBadge status={review.status} />
      </div>
      <p className="mt-1 text-sm text-zinc-600">
        {PRODUCT_TYPE_LABELS[review.productType]} ·{" "}
        {review.channel === "affiliate" && review.affiliateName
          ? `Affiliate: ${review.affiliateName}`
          : CHANNEL_LABELS[review.channel]}{" "}
        · Version {review.version}{" "}
        ·{" "}
        {review.status === "draft" ? (
          <>
            Draft last saved <DateTime date={review.updatedAt} />
          </>
        ) : (
          <>
            Submitted by {review.submittedBy} on{" "}
            <DateTime date={review.createdAt} />
          </>
        )}
      </p>
      <p className="mt-1 text-sm text-zinc-600">
        Needed by{" "}
        <NeededBy
          neededBy={review.neededBy}
          layout="inline"
          decided={review.status === "approved" || review.status === "rejected"}
        />
      </p>

      {review.status === "draft" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-300 bg-white p-4">
          <p className="text-sm text-zinc-600">
            <span className="font-medium text-zinc-900">
              Only you can see this draft.
            </span>{" "}
            Reviewers will not see it until you submit it.
          </p>
          <Link
            href={`/reviews/${review.id}/edit`}
            className="rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800"
          >
            Edit and submit
          </Link>
        </div>
      )}

      {!review.isLatestVersion && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          This is an earlier version.{" "}
          <Link
            href={`/reviews/${review.latestVersionId}`}
            className="font-medium underline underline-offset-2"
          >
            Go to the latest version
          </Link>
        </p>
      )}

      <ReviewPanel review={review} user={user} />

      {review.canReturnToDraft && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white p-4">
          <p className="text-sm text-zinc-600">
            Need to change something? Until a reviewer claims this, you can
            take it back to draft. Reviewers will stop seeing it.
          </p>
          <ReturnToDraftButton reviewId={review.id} />
        </div>
      )}

      {review.laterDraftId && review.status === "rejected" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white p-4">
          <p className="text-sm text-zinc-600">
            You have an unsent draft of version {review.version + 1}.
          </p>
          <Link
            href={`/reviews/${review.laterDraftId}/edit`}
            className="rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800"
          >
            Continue editing
          </Link>
        </div>
      )}

      {review.canResubmit && user.role === "marketer" && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-white p-4">
          <p className="text-sm text-zinc-600">
            Make the changes compliance asked for and send it back as version{" "}
            {review.version + 1}.
          </p>
          <Link
            href={`/reviews/${review.id}/resubmit`}
            className="rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800"
          >
            Revise and resubmit
          </Link>
        </div>
      )}

      {base && <VersionChanges review={review} base={base} />}

      <Section title={`Media (${files.length})`}>
        {files.length === 0 ? (
          <Empty>No files were attached.</Empty>
        ) : (
          <>
            {storageMissing && (
              <p role="alert" className="mb-3 text-sm text-red-700">
                File storage is not configured, so these files cannot be
                opened.
              </p>
            )}
            <ul className="space-y-4">
              {files.map((asset) => (
                <li
                  key={asset.id}
                  className="overflow-hidden rounded-lg border border-zinc-200 bg-white"
                >
                  <AssetPreview asset={asset} />
                  <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate font-medium">
                      {asset.filename}
                    </span>
                    <span className="flex shrink-0 items-center gap-3 text-zinc-600">
                      {formatBytes(asset.sizeBytes)}
                      {asset.url && (
                        <a
                          href={asset.url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-brand-700 underline underline-offset-2"
                        >
                          Open
                        </a>
                      )}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>

      <Section title="Copy">
        {review.copy ? (
          <p className="rounded-lg border border-zinc-200 bg-white p-4 text-sm leading-6 whitespace-pre-wrap wrap-anywhere">
            {review.copy}
          </p>
        ) : (
          <Empty>No copy was provided.</Empty>
        )}
      </Section>

      {review.status !== "draft" && (
        <Section title="AI pre-check">
          <AiCheckSummary check={review.aiCheck} />
        </Section>
      )}

      {rules.length > 0 && (
        <Section
          title={`Automated checks (${rules.length - missingRuleIds.size} of ${rules.length} passed)`}
        >
          <ul className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white text-sm">
            {rules.map((rule) => {
              const missing = missingRuleIds.has(rule.id);
              return (
                <li key={rule.id} className="flex gap-3 px-4 py-2.5">
                  <span
                    className={`shrink-0 font-medium ${missing ? "text-amber-700" : "text-emerald-700"}`}
                  >
                    {missing ? "Missing" : "Found"}
                  </span>
                  <span className="min-w-0 wrap-anywhere">
                    “{rule.phrase}”
                    {rule.description && (
                      <span className="block text-zinc-600">
                        {rule.description}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-zinc-500">
            Checked against the current rules for{" "}
            {PRODUCT_TYPE_LABELS[review.productType].toLowerCase()} copy.
          </p>
        </Section>
      )}

      <Section title="Notes for compliance">
        {review.notes ? (
          <p className="rounded-lg border border-zinc-200 bg-white p-4 text-sm leading-6 whitespace-pre-wrap wrap-anywhere">
            {review.notes}
          </p>
        ) : (
          <Empty>No notes were added.</Empty>
        )}
      </Section>

      {review.history.length > 1 && (
        <Section title="Version history">
          <ol className="divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
            {[...review.history].reverse().map((entry) => {
              const current = entry.id === review.id;
              return (
                <li key={entry.id} className="px-4 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    {current ? (
                      <span className="font-medium">
                        Version {entry.version}
                      </span>
                    ) : (
                      <Link
                        href={`/reviews/${entry.id}`}
                        className="font-medium underline underline-offset-2"
                      >
                        Version {entry.version}
                      </Link>
                    )}
                    <StatusBadge status={entry.status} />
                    {current && (
                      <span className="text-xs text-zinc-500">
                        You are viewing this version
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-zinc-600">
                    Submitted by {entry.submittedBy} on{" "}
                    <DateTime date={entry.createdAt} />
                    {entry.decidedAt && entry.reviewer && (
                      <>
                        {" "}
                        · {entry.status === "approved"
                          ? "Approved"
                          : "Rejected"}{" "}
                        by {entry.reviewer} on{" "}
                        <DateTime date={entry.decidedAt} />
                      </>
                    )}
                  </p>
                  {entry.decisionNotes && (
                    <p className="mt-1 leading-6 whitespace-pre-wrap wrap-anywhere">
                      {entry.decisionNotes}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        </Section>
      )}
    </article>
  );
}

type AssetWithUrl = Omit<ReviewDetail["files"][number], "r2Key"> & {
  url: string | null;
};

/** Short-lived links into the private bucket, made only for signed-in users. */
async function withDownloadUrls(
  files: ReviewDetail["files"],
): Promise<AssetWithUrl[]> {
  return Promise.all(
    files.map(async ({ r2Key, ...asset }) => {
      try {
        return { ...asset, url: await presignDownload(r2Key, asset.filename) };
      } catch (error) {
        if (error instanceof StorageNotConfiguredError) {
          return { ...asset, url: null };
        }
        throw error;
      }
    }),
  );
}

/**
 * What the AI said when this version was submitted. It is advice the
 * marketer saw before sending, not a decision.
 */
function AiCheckSummary({ check }: { check: ReviewDetail["aiCheck"] }) {
  if (!check) {
    return (
      <Empty>
        No AI pre-check was recorded for this version. The check may have
        been unavailable when it was submitted.
      </Empty>
    );
  }

  const unlikely = check.verdict === "unlikely_to_pass";
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span
          className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${
            unlikely
              ? "bg-amber-50 text-amber-800 ring-amber-600/20"
              : "bg-emerald-50 text-emerald-800 ring-emerald-600/20"
          }`}
        >
          {unlikely ? "Unlikely to pass" : "Likely to pass"}
        </span>
        {unlikely && (
          <span className="text-zinc-600">
            The marketer was shown this and submitted anyway.
          </span>
        )}
      </p>
      <p className="mt-2 leading-6 wrap-anywhere">{check.summary}</p>

      {check.issues.length > 0 && (
        <ul className="mt-3 space-y-3">
          {check.issues.map((issue, index) => (
            <li key={index} className="border-t border-zinc-100 pt-3">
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
      )}

      {check.skippedFiles.length > 0 && (
        <p className="mt-3 text-xs text-zinc-500">
          Not checked by the AI:{" "}
          {check.skippedFiles.map((file) => file.filename).join(", ")}.
        </p>
      )}
      <p className="mt-3 text-xs text-zinc-500">
        Generated by AI when this version was submitted. It is advice, not a
        decision.
      </p>
    </div>
  );
}

function AssetPreview({ asset }: { asset: AssetWithUrl }) {
  if (!asset.url) return null;

  if (asset.contentType.startsWith("image/")) {
    return (
      // A presigned, expiring URL: not something next/image can optimise.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={asset.url}
        alt={asset.filename}
        className="max-h-[32rem] w-full bg-zinc-100 object-contain"
      />
    );
  }
  if (asset.contentType.startsWith("video/")) {
    return (
      <video
        src={asset.url}
        controls
        preload="metadata"
        className="max-h-[32rem] w-full bg-black"
      />
    );
  }
  return null;
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-8">
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-zinc-500">{children}</p>;
}
