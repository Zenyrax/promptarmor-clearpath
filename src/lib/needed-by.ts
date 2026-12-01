// "Needed by" is the campaign's launch date: a calendar date stored as
// "YYYY-MM-DD", with no time or time zone. How urgent it is depends on what
// day it is for the person looking, so "today" is always worked out in the
// viewer's own time zone. Shared by server and browser code.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Requests due within this many days (today included) are flagged as soon. */
export const DUE_SOON_DAYS = 2;

/** Today's date as "YYYY-MM-DD" in the given zone, or the runtime's own. */
export function todayIn(timeZone?: string): string {
  try {
    // en-CA formats dates as YYYY-MM-DD.
    return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
  } catch {
    // An unknown zone name, for example from a tampered cookie.
    return new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(
      new Date(),
    );
  }
}

/**
 * The earliest date that is still today somewhere in the world. A launch date
 * before this is in the past for everyone, whatever their time zone.
 */
export function earliestToday(): string {
  // UTC-12, the last place on Earth where a day ends. (The sign in Etc zone
  // names is reversed.)
  return todayIn("Etc/GMT+12");
}

function toUtcMs(isoDate: string) {
  const [year, month, day] = isoDate.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

/** Whole days from `today` to `neededBy`; negative once it has passed. */
export function daysUntil(neededBy: string, today: string) {
  return Math.round((toUtcMs(neededBy) - toUtcMs(today)) / DAY_MS);
}

export type Urgency = "overdue" | "soon" | "later";

export function describeNeededBy(
  neededBy: string,
  today: string,
): { label: string; urgency: Urgency } {
  const days = daysUntil(neededBy, today);
  if (days < 0) {
    return {
      label: days === -1 ? "Overdue by 1 day" : `Overdue by ${-days} days`,
      urgency: "overdue",
    };
  }
  const urgency = days <= DUE_SOON_DAYS ? "soon" : "later";
  if (days === 0) return { label: "Today", urgency };
  if (days === 1) return { label: "Tomorrow", urgency };
  return { label: `In ${days} days`, urgency };
}

let dateFormat: Intl.DateTimeFormat | undefined;

/** "Dec 4, 2026". The same everywhere, since the date has no time zone. */
export function formatNeededBy(neededBy: string) {
  dateFormat ??= new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  });
  return dateFormat.format(new Date(toUtcMs(neededBy)));
}
