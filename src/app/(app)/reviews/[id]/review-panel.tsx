import { DateTime } from "@/components/date-time";
import type { CurrentUser } from "@/lib/auth";
import type { ReviewDetail } from "@/lib/reviews";
import { ClaimButton, DecisionForm, TakeOverButton } from "./review-actions";

/**
 * Where the request stands with compliance, plus the actions this user may
 * take. The buttons are a convenience: the API enforces the same rules.
 */
export function ReviewPanel({
  review,
  user,
}: {
  review: ReviewDetail;
  user: CurrentUser;
}) {
  const isCompliance = user.role === "compliance";
  const isMine = review.reviewerId === user.id;
  const reviewer = review.reviewer ?? "A compliance reviewer";

  let body: React.ReactNode;

  if (review.status === "approved" || review.status === "rejected") {
    const approved = review.status === "approved";
    const withEdits = approved && review.withRequiredEdits;
    body = (
      <>
        <p className="text-sm">
          <span
            className={`font-medium ${approved ? "text-emerald-800" : "text-red-800"}`}
          >
            {withEdits
              ? "Approved with required edits"
              : approved
                ? "Approved"
                : "Rejected"}
          </span>{" "}
          by {reviewer}
          {review.decidedAt && (
            <>
              {" "}
              on <DateTime date={review.decidedAt} />
            </>
          )}
        </p>
        {withEdits ? (
          <div className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3">
            <p className="text-sm font-medium text-amber-900">
              Required edits before publishing
            </p>
            <p className="mt-1 text-sm leading-6 whitespace-pre-wrap text-amber-950 wrap-anywhere">
              {review.decisionNotes}
            </p>
            <p className="mt-2 text-xs text-amber-900">
              {isCompliance
                ? "The marketer makes these edits; it does not come back for another review."
                : "Make these edits, then it can be published. It does not need another review."}
            </p>
          </div>
        ) : review.decisionNotes ? (
          <p className="mt-2 text-sm leading-6 whitespace-pre-wrap wrap-anywhere">
            {review.decisionNotes}
          </p>
        ) : (
          <p className="mt-2 text-sm text-zinc-500">No notes were added.</p>
        )}
      </>
    );
  } else if (review.status === "in_review") {
    body = (
      <>
        <p className="text-sm">
          {isMine ? "You" : reviewer} claimed this request
          {review.claimedAt && (
            <>
              {" "}
              on <DateTime date={review.claimedAt} />
            </>
          )}
          .
        </p>
        {isCompliance && isMine && (
          <div className="mt-4">
            <DecisionForm reviewId={review.id} savedNotes={review.draftNotes} />
          </div>
        )}
        {isCompliance && !isMine && (
          <>
            <p className="mt-1 text-sm text-zinc-600">
              Only {reviewer} can approve or reject it while they hold the
              claim. If they are away, you can take it over.
            </p>
            {review.reviewerId && (
              <div className="mt-3">
                <TakeOverButton
                  reviewId={review.id}
                  fromReviewerId={review.reviewerId}
                  fromReviewer={reviewer}
                />
              </div>
            )}
          </>
        )}
      </>
    );
  } else if (review.status === "pending") {
    body = isCompliance ? (
      <>
        <p className="mb-3 text-sm text-zinc-600">
          Nobody is reviewing this yet. Claim it to approve or reject it; other
          reviewers will see that you have it.
        </p>
        <ClaimButton reviewId={review.id} />
      </>
    ) : (
      <p className="text-sm text-zinc-600">
        Waiting for a compliance reviewer to pick this up.
      </p>
    );
  } else {
    return null;
  }

  return (
    <section
      aria-labelledby="review-panel-heading"
      className="mt-6 rounded-lg border border-zinc-200 bg-white p-4"
    >
      <h2 id="review-panel-heading" className="mb-2 text-sm font-semibold">
        Compliance review
      </h2>
      {body}
    </section>
  );
}
