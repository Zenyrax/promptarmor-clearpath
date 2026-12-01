import { cookies } from "next/headers";
import { todayIn } from "@/lib/needed-by";
import { TIME_ZONE_COOKIE } from "@/lib/time-zone";
import { LocalNeededBy } from "./local-needed-by";

/**
 * A request's launch date with how long is left ("Tomorrow", "Overdue by 2
 * days"), coloured by urgency. `decided` requests show only the date, since
 * there is nothing left to hurry.
 *
 * "Today" is the viewer's: the server uses the zone the browser saved in a
 * cookie, and the browser corrects it on load. Reads cookies, so render it
 * inside <Suspense>.
 */
export async function NeededBy({
  neededBy,
  decided = false,
  layout = "stacked",
}: {
  neededBy: string | null;
  decided?: boolean;
  layout?: "stacked" | "inline";
}) {
  if (!neededBy) return <span className="text-zinc-400">Not set</span>;
  const zone = (await cookies()).get(TIME_ZONE_COOKIE)?.value;
  return (
    <LocalNeededBy
      neededBy={neededBy}
      serverToday={todayIn(zone)}
      decided={decided}
      layout={layout}
    />
  );
}
