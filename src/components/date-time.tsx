import { cookies } from "next/headers";
import { formatDateTime } from "@/lib/labels";
import { TIME_ZONE_COOKIE } from "@/lib/time-zone";
import { LocalDateTime } from "./local-date-time";

/**
 * A date and time in the viewer's local time zone.
 *
 * The server formats it using the zone the browser saved in a cookie. If
 * there is no cookie yet it falls back to UTC, labelled as such, and the
 * browser corrects it on load. Reads cookies, so render it inside <Suspense>.
 */
export async function DateTime({ date }: { date: Date }) {
  const zone = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  return (
    <LocalDateTime
      iso={date.toISOString()}
      serverText={formatDateTime(date, zone)}
    />
  );
}
