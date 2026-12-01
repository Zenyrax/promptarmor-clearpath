"use client";

import { useSyncExternalStore } from "react";
import {
  describeNeededBy,
  formatNeededBy,
  todayIn,
  type Urgency,
} from "@/lib/needed-by";

const subscribe = () => () => {};

const URGENCY_CLASSES: Record<Urgency, string> = {
  overdue: "font-medium text-red-700",
  soon: "font-medium text-amber-700",
  later: "text-zinc-600",
};

/** See NeededBy. Works out "today" in the browser's own time zone. */
export function LocalNeededBy({
  neededBy,
  serverToday,
  decided,
  layout,
}: {
  neededBy: string;
  serverToday: string;
  decided: boolean;
  layout: "stacked" | "inline";
}) {
  const today = useSyncExternalStore(subscribe, () => todayIn(), () => serverToday);
  const date = formatNeededBy(neededBy);

  if (decided) {
    return (
      <time dateTime={neededBy} className="text-zinc-600">
        {date}
      </time>
    );
  }

  const { label, urgency } = describeNeededBy(neededBy, today);
  if (layout === "inline") {
    return (
      <span>
        <time dateTime={neededBy}>{date}</time>{" "}
        <span className={URGENCY_CLASSES[urgency]}>({label})</span>
      </span>
    );
  }
  return (
    <>
      <span className={`block ${URGENCY_CLASSES[urgency]}`}>{label}</span>
      <time dateTime={neededBy} className="mt-0.5 block text-xs text-zinc-500">
        {date}
      </time>
    </>
  );
}
