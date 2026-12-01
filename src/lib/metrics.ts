import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";
import type { CurrentUser } from "./auth";

// Figures for the compliance team's metrics page: how fast requests move,
// how many rounds they take, and what is waiting now. Compliance only.
//
// Times are measured on each request (one version): "submitted" is when it
// was sent for review, "claimed" when a reviewer took it (a take-over resets
// this), "decided" when it was approved or rejected. Requests that were
// never sent (drafts) are never counted.

export const METRIC_PERIODS = ["7", "30", "90", "all"] as const;
export type MetricPeriod = (typeof METRIC_PERIODS)[number];

export const PERIOD_LABELS: Record<MetricPeriod, string> = {
  "7": "Last 7 days",
  "30": "Last 30 days",
  "90": "Last 90 days",
  all: "All time",
};

function assertCompliance(user: CurrentUser) {
  if (user.role !== "compliance") {
    throw new Error("Only compliance reviewers can see metrics.");
  }
}

/** The start of the period, or null for all time. */
function periodStart(period: MetricPeriod) {
  return period === "all"
    ? null
    : new Date(Date.now() - Number(period) * 24 * 60 * 60 * 1000);
}

const num = (value: unknown) => (value === null ? null : Number(value));

/** Seconds, as a median over decided requests (null when there are none). */
const medianSeconds = (from: string, to: string) =>
  sql.raw(
    `percentile_cont(0.5) within group (order by extract(epoch from (r.${to} - r.${from})))`,
  );

export async function getMetrics(user: CurrentUser, period: MetricPeriod) {
  assertCompliance(user);
  const since = periodStart(period);
  // Requests decided within the period.
  const decidedInPeriod = since
    ? // Raw SQL parameters are not converted from Date, so pass a timestamp.
      sql`r.status in ('approved', 'rejected') and r.decided_at >= ${since.toISOString()}::timestamptz`
    : sql`r.status in ('approved', 'rejected')`;

  const [overallRows, queueRows, reviewerRows, productRows, aiRows, runRows] =
    await Promise.all([
      db.execute(sql`
        select
          count(*) filter (where r.status = 'approved') as approved,
          count(*) filter (where r.status = 'approved' and r.with_required_edits) as approved_with_edits,
          count(*) filter (where r.status = 'rejected') as rejected,
          ${medianSeconds("created_at", "decided_at")} as turnaround,
          ${medianSeconds("created_at", "claimed_at")} as wait,
          ${medianSeconds("claimed_at", "decided_at")} as review,
          avg(r.version) filter (where r.status = 'approved') as versions_to_approval,
          count(*) filter (where r.version = 1) as first_decided,
          count(*) filter (where r.version = 1 and r.status = 'approved') as first_approved
        from review_requests r
        where ${decidedInPeriod}
      `),
      // What is waiting right now, whatever the period.
      db.execute(sql`
        select
          count(*) as open,
          count(*) filter (where r.status = 'pending') as unclaimed,
          count(*) filter (where a.needed_by < current_date) as overdue,
          min(r.created_at) filter (where r.status = 'pending') as oldest_unclaimed
        from review_requests r
        join review_assets a on a.id = r.asset_id
        where r.status in ('pending', 'in_review', 'changes_requested')
      `),
      db.execute(sql`
        select
          u.name,
          count(*) as decisions,
          count(*) filter (where r.status = 'approved') as approved,
          ${medianSeconds("created_at", "decided_at")} as turnaround,
          ${medianSeconds("claimed_at", "decided_at")} as review
        from review_requests r
        join users u on u.id = r.claimed_by
        where ${decidedInPeriod}
        group by u.id, u.name
        order by count(*) desc, u.name
      `),
      db.execute(sql`
        select
          p.name,
          count(*) as decisions,
          count(*) filter (where r.version = 1) as first_decided,
          count(*) filter (where r.version = 1 and r.status = 'approved') as first_approved,
          avg(r.version) filter (where r.status = 'approved') as versions_to_approval,
          ${medianSeconds("created_at", "decided_at")} as turnaround
        from review_requests r
        join review_assets a on a.id = r.asset_id
        join products p on p.id = a.product_id
        where ${decidedInPeriod}
        group by p.id, p.name, p.created_at
        order by p.created_at
      `),
      // How the automated review's verdict compared with the decision.
      db.execute(sql`
        select c.verdict, r.status, count(*) as total
        from review_requests r
        join ai_checks c on c.review_request_id = r.id
        where ${decidedInPeriod}
        group by c.verdict, r.status
      `),
      // Every run counts, including runs on content the marketer then
      // changed and checked again (those are not attached to a request), so
      // runs are compared with requests sent in the same period rather than
      // counted per request.
      db.execute(sql`
        select
          (select count(*) from ai_checks c
            where ${since ? sql`c.created_at >= ${since.toISOString()}::timestamptz` : sql`true`}) as runs,
          (select count(*) from review_requests r
            where r.status <> 'draft'
              and ${since ? sql`r.created_at >= ${since.toISOString()}::timestamptz` : sql`true`}) as submitted
      `),
    ]);

  const overall = overallRows[0] as Record<string, unknown>;
  const queue = queueRows[0] as Record<string, unknown>;
  const approved = Number(overall.approved);
  const rejected = Number(overall.rejected);
  const firstDecided = Number(overall.first_decided);

  const runs = runRows[0] as Record<string, unknown>;
  const ai = {
    likelyApproved: 0,
    likelyTotal: 0,
    unlikelyRejected: 0,
    unlikelyTotal: 0,
    /** Automated review runs in the period. */
    runs: Number(runs.runs),
    /** Requests sent for review in the period (each version counts). */
    submitted: Number(runs.submitted),
  };
  for (const row of aiRows as Record<string, unknown>[]) {
    const total = Number(row.total);
    if (row.verdict === "likely_to_pass") {
      ai.likelyTotal += total;
      if (row.status === "approved") ai.likelyApproved += total;
    } else {
      ai.unlikelyTotal += total;
      if (row.status === "rejected") ai.unlikelyRejected += total;
    }
  }

  return {
    decisions: approved + rejected,
    approved,
    /** Approvals that came with edits to make instead of another round. */
    approvedWithEdits: Number(overall.approved_with_edits),
    rejected,
    medianTurnaroundSeconds: num(overall.turnaround),
    medianWaitSeconds: num(overall.wait),
    medianReviewSeconds: num(overall.review),
    /** The average version number at which requests were approved. */
    averageVersionsToApproval: num(overall.versions_to_approval),
    /** Of first versions decided, the share approved (null if none). */
    firstPassRate:
      firstDecided > 0 ? Number(overall.first_approved) / firstDecided : null,
    queue: {
      open: Number(queue.open),
      unclaimed: Number(queue.unclaimed),
      overdue: Number(queue.overdue),
      oldestUnclaimed: queue.oldest_unclaimed
        ? new Date(queue.oldest_unclaimed as string)
        : null,
    },
    byReviewer: (reviewerRows as Record<string, unknown>[]).map((row) => ({
      name: String(row.name),
      decisions: Number(row.decisions),
      approved: Number(row.approved),
      medianTurnaroundSeconds: num(row.turnaround),
      medianReviewSeconds: num(row.review),
    })),
    byProduct: (productRows as Record<string, unknown>[]).map((row) => {
      const first = Number(row.first_decided);
      return {
        name: String(row.name),
        decisions: Number(row.decisions),
        firstPassRate: first > 0 ? Number(row.first_approved) / first : null,
        averageVersionsToApproval: num(row.versions_to_approval),
        medianTurnaroundSeconds: num(row.turnaround),
      };
    }),
    ai,
  };
}

export type Metrics = Awaited<ReturnType<typeof getMetrics>>;
