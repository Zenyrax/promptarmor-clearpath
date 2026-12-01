import type { ReviewStatus } from "@/db/schema";
import { STATUS_LABELS } from "@/lib/labels";

const STYLES: Record<ReviewStatus, string> = {
  draft: "bg-zinc-100 text-zinc-700 ring-zinc-500/20",
  pending: "bg-amber-50 text-amber-800 ring-amber-600/20",
  in_review: "bg-sky-50 text-sky-800 ring-sky-600/20",
  changes_requested: "bg-violet-50 text-violet-800 ring-violet-600/20",
  approved: "bg-emerald-50 text-emerald-800 ring-emerald-600/20",
  rejected: "bg-red-50 text-red-800 ring-red-600/20",
};

/**
 * `withRequiredEdits` marks an approval that came with edits to make before
 * publishing: still an approval, labelled so it is not mistaken for a clean
 * one.
 */
export function StatusBadge({
  status,
  withRequiredEdits = false,
}: {
  status: ReviewStatus;
  withRequiredEdits?: boolean;
}) {
  const withEdits = status === "approved" && withRequiredEdits;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ring-inset ${STYLES[status]}`}
    >
      {withEdits ? "Approved with edits" : STATUS_LABELS[status]}
    </span>
  );
}
