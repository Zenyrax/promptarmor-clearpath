import Link from "next/link";
import type { ComparisonBase, ReviewDetail } from "@/lib/reviews";
import { diffCopy, diffFiles, type FileChange } from "@/lib/version-diff";

const FILE_CHANGE_STYLES: Record<
  FileChange["kind"],
  { label: string; className: string }
> = {
  added: { label: "Added", className: "bg-emerald-50 text-emerald-800" },
  updated: { label: "Updated", className: "bg-amber-50 text-amber-800" },
  removed: { label: "Removed", className: "bg-red-50 text-red-800" },
  kept: { label: "Unchanged", className: "bg-zinc-100 text-zinc-600" },
};

function plural(count: number, word: string) {
  return `${count} ${word}${count === 1 ? "" : "s"}`;
}

/** "Copy edited: 30 words added, 5 removed · 1 image updated", roughly. */
function summarize(
  copy: ReturnType<typeof diffCopy>,
  files: FileChange[],
): string {
  const parts: string[] = [];
  if (copy.rewritten) {
    parts.push("Copy rewritten");
  } else if (copy.changed) {
    const counts = [
      copy.addedWords > 0 && `${plural(copy.addedWords, "word")} added`,
      copy.removedWords > 0 &&
        `${copy.addedWords > 0 ? copy.removedWords : plural(copy.removedWords, "word")} removed`,
    ].filter(Boolean);
    parts.push(
      counts.length > 0
        ? `Copy edited: ${counts.join(", ")}`
        : "Spacing edited",
    );
  } else {
    parts.push("Copy unchanged");
  }

  const byKind = (kind: FileChange["kind"]) =>
    files.filter((file) => file.kind === kind).length;
  const fileParts = (["updated", "added", "removed"] as const)
    .map(
      (kind) => byKind(kind) > 0 && `${plural(byKind(kind), "file")} ${kind}`,
    )
    .filter(Boolean);
  if (fileParts.length > 0) parts.push(fileParts.join(", "));
  else if (files.length > 0) parts.push("Files unchanged");

  return parts.join(" · ");
}

/**
 * What changed from an earlier version to this one, collapsed to a one-line
 * summary until opened: the earlier version's decision notes, the copy
 * with removed text struck through in red and added text in green, and each
 * file marked added, updated, removed or unchanged. Older versions can be
 * chosen to compare against; the default is the one just before.
 */
export function VersionChanges({
  review,
  base,
}: {
  review: ReviewDetail;
  base: ComparisonBase;
}) {
  const copy = diffCopy(base.copy, review.copy);
  const files = diffFiles(base.files, review.files);
  const filesChanged = files.some((file) => file.kind !== "kept");

  return (
    <section className="mt-8" aria-labelledby="changes-heading">
      <details
        // Open after choosing another version to compare with.
        open={Boolean(base.chosen)}
        className="group overflow-hidden rounded-lg border border-zinc-200 bg-white text-sm"
      >
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-zinc-50 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span id="changes-heading" className="block font-semibold">
              What changed since version {base.version}
            </span>
            <span className="mt-0.5 block text-zinc-600">
              {summarize(copy, files)}
            </span>
          </span>
          <span className="shrink-0 rounded-md border border-zinc-300 bg-white px-3 py-1.5 font-medium group-open:hidden">
            Show changes
          </span>
          <span className="hidden shrink-0 rounded-md border border-zinc-300 bg-white px-3 py-1.5 font-medium group-open:inline">
            Hide changes
          </span>
        </summary>

        {base.earlier.length > 1 && (
          <nav
            aria-label="Compare with version"
            className="flex flex-wrap items-center gap-1 border-t border-zinc-200 px-4 py-2 text-xs"
          >
            <span className="mr-1 text-zinc-500">Compare with</span>
            {base.earlier.map((entry) => (
              <Link
                key={entry.id}
                href={`/reviews/${review.id}?compare=${entry.id}`}
                scroll={false}
                aria-current={entry.id === base.id ? "true" : undefined}
                className={`rounded-md px-2 py-1 font-medium ${
                  entry.id === base.id
                    ? "bg-brand-100 text-brand-900"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                }`}
              >
                Version {entry.version}
              </Link>
            ))}
          </nav>
        )}

        {base.decisionNotes && (
          <div className="border-t border-zinc-200 bg-zinc-50 px-4 py-3">
            <p className="text-xs font-medium text-zinc-600">
              Why version {base.version} was{" "}
              {base.status === "rejected" ? "rejected" : "approved"}
              {base.reviewer ? ` (${base.reviewer})` : ""}
            </p>
            <p className="mt-1 leading-6 whitespace-pre-wrap wrap-anywhere">
              {base.decisionNotes}
            </p>
          </div>
        )}

        <div className="border-t border-zinc-200 px-4 py-3">
          <p className="text-xs font-medium text-zinc-600">Copy</p>
          {copy.rewritten && (
            <p className="mt-1 text-xs text-zinc-500">
              Too much changed to mark individual words, so the old copy is
              shown first, then the new.
            </p>
          )}
          {copy.changed ? (
            <p className="mt-2 leading-6 whitespace-pre-wrap wrap-anywhere">
              {copy.parts.map((part, index) =>
                part.kind === "added" ? (
                  <ins
                    key={index}
                    className="rounded-sm bg-emerald-100 text-emerald-900 no-underline"
                  >
                    {part.text}
                  </ins>
                ) : part.kind === "removed" ? (
                  <del
                    key={index}
                    className="rounded-sm bg-red-100 text-red-800 line-through"
                  >
                    {part.text}
                  </del>
                ) : (
                  <span key={index}>{part.text}</span>
                ),
              )}
            </p>
          ) : (
            <p className="mt-1 text-zinc-500">No changes to the copy.</p>
          )}
        </div>

        {filesChanged && (
          <div className="border-t border-zinc-200 px-4 py-3">
            <p className="text-xs font-medium text-zinc-600">Files</p>
            <ul className="mt-2 space-y-1.5">
              {files.map((file, index) => {
                const style = FILE_CHANGE_STYLES[file.kind];
                return (
                  <li key={index} className="flex items-center gap-2">
                    <span
                      className={`w-20 shrink-0 rounded px-1.5 py-0.5 text-center text-xs font-medium ${style.className}`}
                    >
                      {style.label}
                    </span>
                    <span
                      className={`min-w-0 truncate ${file.kind === "removed" ? "text-zinc-500 line-through" : ""}`}
                    >
                      {file.filename}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </details>
    </section>
  );
}
