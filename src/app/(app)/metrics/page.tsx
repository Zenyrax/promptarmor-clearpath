import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { DateTime } from "@/components/date-time";
import { requireUser } from "@/lib/auth";
import {
  METRIC_PERIODS,
  PERIOD_LABELS,
  getMetrics,
  type MetricPeriod,
  type Metrics,
} from "@/lib/metrics";

export const metadata: Metadata = { title: "Metrics" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function MetricsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-xl font-semibold tracking-tight">Metrics</h1>
      <p className="mt-1 text-sm text-zinc-600">
        How quickly requests move through review, and how many rounds they take.
      </p>
      <Suspense
        fallback={<p className="mt-6 text-sm text-zinc-500">Loading…</p>}
      >
        <MetricsBody searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/** "45 min", "6.5 h", "2.3 days", or a dash when there is nothing to show. */
function formatDuration(seconds: number | null) {
  if (seconds === null) return "—";
  const hours = seconds / 3600;
  if (hours < 1) return `${Math.max(1, Math.round(seconds / 60))} min`;
  if (hours < 48)
    return `${hours < 10 ? hours.toFixed(1) : Math.round(hours)} h`;
  return `${(hours / 24).toFixed(1)} days`;
}

function formatPercent(rate: number | null) {
  return rate === null ? "—" : `${Math.round(rate * 100)}%`;
}

function formatVersions(value: number | null) {
  return value === null ? "—" : value.toFixed(1);
}

async function MetricsBody({ searchParams }: { searchParams: SearchParams }) {
  const user = await requireUser();
  if (user.role !== "compliance") redirect("/reviews");

  const requested = (await searchParams).period;
  const period: MetricPeriod =
    METRIC_PERIODS.find((candidate) => candidate === requested) ?? "30";
  const metrics = await getMetrics(user, period);
  const noDecisions = metrics.decisions === 0;

  return (
    <>
      <section aria-labelledby="queue-heading" className="mt-6">
        <h2 id="queue-heading" className="text-sm font-semibold">
          Waiting now
        </h2>
        <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Open requests" value={String(metrics.queue.open)} />
          <Tile
            label="Unclaimed"
            value={String(metrics.queue.unclaimed)}
            href="/reviews?unclaimed=1"
          />
          <Tile
            label="Past their launch date"
            value={String(metrics.queue.overdue)}
          />
          <Tile
            label="Oldest unclaimed since"
            value={
              metrics.queue.oldestUnclaimed ? (
                <span className="text-base">
                  <DateTime date={metrics.queue.oldestUnclaimed} />
                </span>
              ) : (
                "—"
              )
            }
          />
        </div>
      </section>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Decisions</h2>
        <nav aria-label="Period" className="flex flex-wrap gap-1">
          {METRIC_PERIODS.map((option) => (
            <Link
              key={option}
              href={option === "30" ? "/metrics" : `/metrics?period=${option}`}
              aria-current={option === period ? "page" : undefined}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                option === period
                  ? "bg-brand-100 text-brand-900"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900"
              }`}
            >
              {PERIOD_LABELS[option]}
            </Link>
          ))}
        </nav>
      </div>

      {noDecisions ? (
        <p className="mt-3 rounded-lg border border-dashed border-zinc-300 bg-white px-6 py-10 text-center text-sm text-zinc-600">
          No requests were approved or rejected in this period.
        </p>
      ) : (
        <>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Tile
              label="Median turnaround"
              value={formatDuration(metrics.medianTurnaroundSeconds)}
              detail="From submission to decision"
            />
            <Tile
              label="Median wait to be claimed"
              value={formatDuration(metrics.medianWaitSeconds)}
              detail="From submission to a reviewer taking it"
            />
            <Tile
              label="Median review time"
              value={formatDuration(metrics.medianReviewSeconds)}
              detail="From claim to decision"
            />
            <Tile
              label="Decisions"
              value={String(metrics.decisions)}
              detail={`${metrics.approved} approved${
                metrics.approvedWithEdits > 0
                  ? ` (${metrics.approvedWithEdits} with edits)`
                  : ""
              }, ${metrics.rejected} rejected`}
            />
            <Tile
              label="Approved on the first version"
              value={formatPercent(metrics.firstPassRate)}
              detail="Of first versions decided"
            />
            <Tile
              label="Average versions to approval"
              value={formatVersions(metrics.averageVersionsToApproval)}
              detail="1.0 means approved first time"
            />
          </div>

          <section aria-labelledby="reviewers-heading" className="mt-10">
            <h2 id="reviewers-heading" className="text-sm font-semibold">
              By reviewer
            </h2>
            <Table
              columns={[
                "Reviewer",
                "Decisions",
                "Approved",
                "Median turnaround",
                "Median review time",
              ]}
              rows={metrics.byReviewer.map((row) => [
                row.name,
                String(row.decisions),
                formatPercent(row.approved / row.decisions),
                formatDuration(row.medianTurnaroundSeconds),
                formatDuration(row.medianReviewSeconds),
              ])}
            />
          </section>

          <section aria-labelledby="products-heading" className="mt-10">
            <h2 id="products-heading" className="text-sm font-semibold">
              By product
            </h2>
            <Table
              columns={[
                "Product",
                "Decisions",
                "Approved first time",
                "Versions to approval",
                "Median turnaround",
              ]}
              rows={metrics.byProduct.map((row) => [
                row.name,
                String(row.decisions),
                formatPercent(row.firstPassRate),
                formatVersions(row.averageVersionsToApproval),
                formatDuration(row.medianTurnaroundSeconds),
              ])}
            />
          </section>
        </>
      )}

      <AiAgreement ai={metrics.ai} />

      <p className="mt-10 text-xs text-zinc-500">
        Each version of a request counts once. Medians use requests decided in
        the period; taking over a claim restarts its review time. Automated
        review runs include re-runs after edits, divided by requests sent in the
        period.
      </p>
    </>
  );
}

function Tile({
  label,
  value,
  detail,
  href,
}: {
  label: string;
  value: React.ReactNode;
  detail?: string;
  href?: string;
}) {
  const body = (
    <>
      <p className="text-xs font-medium text-zinc-600">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums text-zinc-900">
        {value}
      </p>
      {detail && <p className="mt-1 text-xs text-zinc-500">{detail}</p>}
    </>
  );
  const className = "rounded-lg border border-zinc-200 bg-white p-4";
  return href ? (
    <Link href={href} className={`${className} block hover:bg-brand-50`}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

/**
 * How much the automated review is used, and how often its prediction
 * matched the reviewer: a "likely to pass" that was approved, an "unlikely"
 * that was rejected. Shown whenever it ran or judged a decided request.
 */
function AiAgreement({ ai }: { ai: Metrics["ai"] }) {
  const total = ai.likelyTotal + ai.unlikelyTotal;
  if (total === 0 && ai.runs === 0) return null;
  const agreed = ai.likelyApproved + ai.unlikelyRejected;
  return (
    <section aria-labelledby="ai-heading" className="mt-10">
      <h2 id="ai-heading" className="text-sm font-semibold">
        Automated review
      </h2>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label="Runs per submitted request"
          value={ai.submitted > 0 ? (ai.runs / ai.submitted).toFixed(1) : "—"}
          detail={`${ai.runs} ${ai.runs === 1 ? "run" : "runs"} for ${ai.submitted} ${ai.submitted === 1 ? "request" : "requests"} submitted`}
        />
        <Tile
          label="Matched the reviewer's decision"
          value={formatPercent(total > 0 ? agreed / total : null)}
          detail={`${agreed} of ${total} decided requests with a result`}
        />
        <Tile
          label="“Likely to pass” that were approved"
          value={formatPercent(
            ai.likelyTotal > 0 ? ai.likelyApproved / ai.likelyTotal : null,
          )}
          detail={`${ai.likelyApproved} of ${ai.likelyTotal}`}
        />
        <Tile
          label="“Unlikely to pass” that were rejected"
          value={formatPercent(
            ai.unlikelyTotal > 0
              ? ai.unlikelyRejected / ai.unlikelyTotal
              : null,
          )}
          detail={`${ai.unlikelyRejected} of ${ai.unlikelyTotal}`}
        />
      </div>
    </section>
  );
}

function Table({ columns, rows }: { columns: string[]; rows: string[][] }) {
  return (
    <div className="mt-2 overflow-x-auto rounded-lg border border-zinc-200 bg-white">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-zinc-200 bg-brand-50 text-xs text-brand-900">
          <tr>
            {columns.map((column, index) => (
              <th
                key={column}
                scope="col"
                className={`px-4 py-2.5 font-medium whitespace-nowrap ${index > 0 ? "text-right" : ""}`}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100">
          {rows.map((row) => (
            <tr key={row[0]}>
              {row.map((cell, index) => (
                <td
                  key={index}
                  className={`px-4 py-3 whitespace-nowrap ${
                    index === 0
                      ? "font-medium"
                      : "text-right text-zinc-600 tabular-nums"
                  }`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
