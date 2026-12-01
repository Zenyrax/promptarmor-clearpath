import type { Metadata } from "next";
import { Suspense } from "react";
import Form from "next/form";
import Link from "next/link";
import { DateTime } from "@/components/date-time";
import { NeededBy } from "@/components/needed-by";
import { StatusBadge } from "@/components/status-badge";
import { requireUser } from "@/lib/auth";
import { CHANNEL_LABELS } from "@/lib/labels";
import {
  MAX_SEARCH_LENGTH,
  REVIEW_VIEWS,
  defaultDirection,
  defaultListOptions,
  listClaimedBy,
  listDrafts,
  listReviews,
  parseListOptions,
  type ReviewListItem,
  type ReviewListOptions,
  type ReviewSort,
  type ReviewView,
} from "@/lib/reviews";

export const metadata: Metadata = { title: "Review requests" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function ReviewsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <>
      <div className="flex min-h-9 items-center justify-between gap-4">
        <h1 className="text-xl font-semibold tracking-tight">
          Review requests
        </h1>
        <Suspense fallback={null}>
          <NewRequestLink />
        </Suspense>
      </div>
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <Reviews searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function NewRequestLink() {
  const user = await requireUser();
  if (user.role !== "marketer") return null;
  return (
    <Link
      href="/reviews/new"
      className="rounded-md bg-brand-700 px-3 py-2 text-sm font-medium text-white hover:bg-brand-800"
    >
      New request
    </Link>
  );
}

const VIEWS: { view: ReviewView; label: string }[] = [
  { view: "open", label: "Open" },
  { view: "approved", label: "Approved" },
  { view: "rejected", label: "Rejected" },
];

const EMPTY_MESSAGES: Record<ReviewView, string> = {
  open: "Nothing is waiting for review.",
  approved: "No requests have been approved yet.",
  rejected: "No requests have been rejected yet.",
};

type ListState = ReviewListOptions & { view: ReviewView };

/** Whether the list is in its tab's default order. */
function isDefaultSort({ view, sort, dir }: ListState) {
  const defaults = defaultListOptions(view);
  return sort === defaults.sort && dir === defaults.dir;
}

/**
 * The same search on another tab. A sort the user chose carries over; the
 * default order is swapped for the other tab's default.
 */
function switchTab(state: ListState, view: ReviewView): ListState {
  // The unclaimed filter only applies to the open tab.
  const kept = { ...state, unclaimed: view === "open" && state.unclaimed };
  return isDefaultSort(state)
    ? { ...kept, ...defaultListOptions(view), view }
    : { ...kept, view };
}

/** The list URL for a given tab, filter, search and sort, leaving out defaults. */
function listHref(state: ListState) {
  const { view, q, sort, dir, unclaimed } = state;
  const params = new URLSearchParams();
  if (view !== "open") params.set("view", view);
  if (view === "open" && unclaimed) params.set("unclaimed", "1");
  if (q) params.set("q", q);
  if (!isDefaultSort(state)) {
    params.set("sort", sort);
    params.set("dir", dir);
  }
  const query = params.toString();
  return query ? `/reviews?${query}` : "/reviews";
}

async function Reviews({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();

  const params = await searchParams;
  const param = (name: string) => {
    const value = params[name];
    return Array.isArray(value) ? value[0] : value;
  };
  const view: ReviewView =
    REVIEW_VIEWS.find((candidate) => candidate === param("view")) ?? "open";
  const state: ListState = { view, ...parseListOptions(param, view) };

  const [reviews, claimed, drafts] = await Promise.all([
    listReviews(user, view, state),
    user.role === "compliance" ? listClaimedBy(user) : [],
    user.role === "marketer" ? listDrafts(user) : [],
  ]);
  // Either personal section pushes the shared list down under its own heading.
  const hasPersonalSection = claimed.length > 0 || drafts.length > 0;

  return (
    <>
      {claimed.length > 0 && (
        <section aria-labelledby="my-reviews-heading" className="mt-6">
          <h2 id="my-reviews-heading" className="text-sm font-semibold">
            In review by you
            <span className="ml-2 font-normal text-zinc-500">
              {claimed.length}
            </span>
          </h2>
          <ReviewsTable
            reviews={claimed}
            dateLabel="Claimed"
            dateOf={(review) => review.claimedAt ?? review.createdAt}
          />
        </section>
      )}

      {drafts.length > 0 && (
        <section aria-labelledby="my-drafts-heading" className="mt-6">
          <h2 id="my-drafts-heading" className="text-sm font-semibold">
            Your drafts
            <span className="ml-2 font-normal text-zinc-500">
              {drafts.length}
            </span>
          </h2>
          <ReviewsTable
            reviews={drafts}
            dateLabel="Last saved"
            dateOf={(review) => review.updatedAt}
          />
        </section>
      )}

      <section aria-labelledby="all-reviews-heading" className="mt-6">
        {hasPersonalSection && (
          <h2 id="all-reviews-heading" className="mb-2 text-sm font-semibold">
            {user.role === "marketer" ? "Your requests" : "All requests"}
          </h2>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <nav aria-label="Filter requests" className="flex gap-1">
              {VIEWS.map((item) => (
                <Link
                  key={item.view}
                  // Switching tabs keeps the search, and the sort if chosen.
                  href={listHref(switchTab(state, item.view))}
                  aria-current={item.view === view ? "page" : undefined}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                    item.view === view
                      ? "bg-brand-100 text-brand-900"
                      : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
                  }`}
                >
                  {item.label}
                </Link>
              ))}
            </nav>
            {view === "open" && <UnclaimedToggle state={state} />}
          </div>
          <SearchForm
            state={state}
            ownRequestsOnly={user.role === "marketer"}
          />
        </div>

        {reviews.length > 0 && (
          <p className="mt-3 text-sm text-zinc-600 wrap-anywhere" role="status">
            {reviews.length} {state.unclaimed ? "unclaimed" : view}{" "}
            {reviews.length === 1 ? "request" : "requests"}
            {state.q && <> matching “{state.q}”</>}
          </p>
        )}

        {reviews.length === 0 ? (
          <div className="mt-3 rounded-lg border border-dashed border-zinc-300 bg-white px-6 py-12 text-center">
            {state.q ? (
              <>
                <p className="text-sm font-medium wrap-anywhere">
                  No {state.unclaimed ? "unclaimed" : view} requests match “
                  {state.q}”.
                </p>
                <p className="mt-1 text-sm text-zinc-600">
                  {user.role === "marketer"
                    ? "Search looks at the title and product of your own requests."
                    : "Search looks at the title, the product and who submitted it."}
                </p>
              </>
            ) : (
              <>
                <p className="text-sm font-medium">
                  {state.unclaimed
                    ? "Every open request has been claimed."
                    : EMPTY_MESSAGES[view]}
                </p>
                {view === "open" && !state.unclaimed && (
                  <p className="mt-1 text-sm text-zinc-600">
                    {user.role === "marketer"
                      ? "Submit a new request to send material to compliance."
                      : "New submissions from marketing will appear here."}
                  </p>
                )}
              </>
            )}
          </div>
        ) : (
          <ReviewsTable
            reviews={reviews}
            showStatusAndReviewer
            sortState={state}
            dateLabel={view === "open" ? "Submitted" : "Decided"}
            dateOf={(review) =>
              view !== "open" && review.decidedAt
                ? review.decidedAt
                : review.createdAt
            }
          />
        )}
      </section>
    </>
  );
}

/**
 * Narrows the open tab to requests nobody has claimed yet, or back to all of
 * them. A link, like the tabs, so the server does the filtering.
 */
function UnclaimedToggle({ state }: { state: ListState }) {
  const on = Boolean(state.unclaimed);
  return (
    <Link
      href={listHref({ ...state, unclaimed: !on })}
      aria-label={
        on ? "Show all open requests" : "Show only unclaimed requests"
      }
      className={`flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium ${
        on
          ? "border-brand-600 bg-brand-50 text-brand-900"
          : "border-zinc-300 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
      }`}
    >
      <span
        aria-hidden="true"
        className={`flex size-4 items-center justify-center rounded border text-[10px] leading-none ${
          on ? "border-brand-700 bg-brand-700 text-white" : "border-zinc-400"
        }`}
      >
        {on ? "✓" : ""}
      </span>
      Unclaimed only
    </Link>
  );
}

/**
 * A plain GET form: submitting puts `q` in the URL and the server filters.
 * The hidden fields carry the current tab and sort along.
 */
function SearchForm({
  state,
  ownRequestsOnly,
}: {
  state: ListState;
  /** A marketer only ever sees their own, so searching by submitter is moot. */
  ownRequestsOnly: boolean;
}) {
  const sorted = !isDefaultSort(state);

  return (
    <Form action="/reviews" role="search" className="flex items-center gap-2">
      {state.view !== "open" && (
        <input type="hidden" name="view" value={state.view} />
      )}
      {state.view === "open" && state.unclaimed && (
        <input type="hidden" name="unclaimed" value="1" />
      )}
      {sorted && (
        <>
          <input type="hidden" name="sort" value={state.sort} />
          <input type="hidden" name="dir" value={state.dir} />
        </>
      )}
      <input
        // Re-created when the search changes, so Clear empties the box.
        key={state.q ?? ""}
        type="search"
        name="q"
        defaultValue={state.q ?? ""}
        maxLength={MAX_SEARCH_LENGTH}
        placeholder={
          ownRequestsOnly
            ? "Search title or product"
            : "Search title, product or submitter"
        }
        aria-label={
          ownRequestsOnly
            ? "Search your requests by title or product"
            : "Search requests by title, product or submitter"
        }
        className="w-56 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm shadow-xs outline-none focus:border-brand-600 focus:ring-1 focus:ring-brand-600"
      />
      <button
        type="submit"
        className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-brand-50"
      >
        Search
      </button>
      {state.q && (
        <Link
          href={listHref({ ...state, q: undefined })}
          className="text-sm text-zinc-600 underline-offset-2 hover:underline"
        >
          Clear
        </Link>
      )}
    </Form>
  );
}

function ReviewsTable({
  reviews,
  showStatusAndReviewer = false,
  sortState,
  dateLabel,
  dateOf,
}: {
  reviews: ReviewListItem[];
  /** Left out where every row has the same status and reviewer. */
  showStatusAndReviewer?: boolean;
  /** When given, the column headers become links that sort the list. */
  sortState?: ListState;
  dateLabel: string;
  dateOf: (review: ReviewListItem) => Date;
}) {
  return (
    <div className="mt-3 overflow-x-auto rounded-lg border border-zinc-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-zinc-200 bg-brand-50 text-xs text-brand-900">
          <tr>
            <Th sort="title" state={sortState}>
              Title
            </Th>
            <Th sort="product" state={sortState}>
              Product
            </Th>
            <Th sort="submittedBy" state={sortState}>
              Submitted by
            </Th>
            <Th sort="neededBy" state={sortState}>
              Needed by
            </Th>
            {showStatusAndReviewer && (
              <>
                <Th sort="status" state={sortState}>
                  Status
                </Th>
                <Th sort="reviewer" state={sortState}>
                  Reviewer
                </Th>
              </>
            )}
            <Th sort="date" state={sortState}>
              {dateLabel}
            </Th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {reviews.map((review) => (
            <tr key={review.id} className="hover:bg-brand-50">
              <td className="max-w-xs px-4 py-3 font-medium">
                <Link
                  href={`/reviews/${review.id}`}
                  className="line-clamp-2 underline-offset-2 hover:underline"
                >
                  {review.title}
                </Link>
                <span className="mt-0.5 block text-xs font-normal text-zinc-500">
                  Version {review.version}
                </span>
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-zinc-600">
                {review.productName}
                <span className="mt-0.5 block max-w-48 truncate text-xs text-zinc-500">
                  {review.channel === "affiliate" && review.affiliateName
                    ? `Affiliate: ${review.affiliateName}`
                    : CHANNEL_LABELS[review.channel]}
                </span>
              </td>
              <td className="px-4 py-3 whitespace-nowrap text-zinc-600">
                {review.submittedBy}
              </td>
              <td className="px-4 py-3 whitespace-nowrap">
                <NeededBy
                  neededBy={review.neededBy}
                  decided={
                    review.status === "approved" || review.status === "rejected"
                  }
                />
              </td>
              {showStatusAndReviewer && (
                <>
                  <td className="px-4 py-3">
                    <StatusBadge
                      status={review.status}
                      withRequiredEdits={review.withRequiredEdits}
                    />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-zinc-600">
                    {review.reviewer ?? (
                      <span className="text-zinc-400">Unclaimed</span>
                    )}
                  </td>
                </>
              )}
              <td className="px-4 py-3 whitespace-nowrap text-zinc-600">
                <DateTime date={dateOf(review)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Th({
  children,
  sort,
  state,
}: {
  children: React.ReactNode;
  sort: ReviewSort;
  state?: ListState;
}) {
  if (!state) {
    return (
      <th scope="col" className="px-4 py-2.5 font-medium whitespace-nowrap">
        {children}
      </th>
    );
  }

  const active = state.sort === sort;
  // Clicking the active column flips it; a new column starts in its natural
  // direction (A to Z for text, soonest launch date first, newest first for
  // other dates).
  const nextDir = active
    ? state.dir === "asc"
      ? "desc"
      : "asc"
    : defaultDirection(sort);

  return (
    <th
      scope="col"
      aria-sort={
        active ? (state.dir === "asc" ? "ascending" : "descending") : undefined
      }
      className="px-4 py-2.5 font-medium whitespace-nowrap"
    >
      <Link
        href={listHref({ ...state, sort, dir: nextDir })}
        className={`inline-flex items-center gap-1 hover:text-zinc-900 ${active ? "text-zinc-900" : ""}`}
      >
        {children}
        <span aria-hidden="true" className={active ? "" : "invisible"}>
          {active && state.dir === "asc" ? "▲" : "▼"}
        </span>
      </Link>
    </th>
  );
}
